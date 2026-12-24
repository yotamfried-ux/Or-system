import {expect,test,vi} from "vitest";
import {randomUUID} from "node:crypto";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
vi.mock("server-only",()=>({}));

test("disposable concurrent mail delivery, stale claims, final crash, throttle and retry",async()=>{
  const db=new Client({connectionString:isolatedDatabase()});
  const runtime=new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL) ?? "");
  expect(runtime.username).toBe("or_runtime");
  expect(runtime.port).toBe(new URL(isolatedDatabase() ?? "").port);
  await db.connect();
  const {pool,withRequestContext}=await import("../../src/lib/cloudsql-client");
  const {enqueueTransactionalEmail,enqueueInTransaction,processEmailOutbox}=await import("../../src/server/email");
  const run=randomUUID();
  const message=(i:number)=>({kind:"security_notice" as const,idempotencyKey:run+"-"+i,subject:"עדכון בדיקה",bodyText:"בדיקה בלבד",recipientEmail:i+"@example.invalid"});
  const sent=new Set<string>();
  const accept={provider:"synthetic",send:async({idempotencyKey:key}:{idempotencyKey:string})=>{
    if(!key.startsWith(run)||sent.has(key)) throw Error("unexpected message");
    sent.add(key);
    return {ok:true as const,provider:"synthetic",messageId:key};
  }};
  const receipt=async(i:number)=>(await db.query("select status,lease_id,attempts,last_error_code,provider_message_id,next_attempt_at>now() delayed from auth.email_outbox where idempotency_key=$1",[message(i).idempotencyKey])).rows[0];
  try {
    const user=randomUUID();
    await db.query("insert into auth.users(id,email) values ($1,$2)",[user,user+"@example.invalid"]);
    await expect(withRequestContext({uid:null,role:"or_identity"},async tx=>{
      await tx.query("insert into auth.email_changes(id,user_id,new_email,token_hash,expires_at) values ($1,$2,$3,repeat('a',64),now()+interval '20 minutes')",[run,user,run+"@example.invalid"]);
      await enqueueInTransaction(tx,{...message(70),kind:"email_change_new",tokenId:run,userId:user});
      throw Error("rollback_probe");
    })).rejects.toThrow("rollback_probe");
    expect((await db.query("select from auth.email_changes where id=$1",[run])).rowCount).toBe(0);
    expect(await receipt(70)).toBeUndefined();
    const pending=await db.query("select count(*) from auth.email_outbox where status in ('queued','sending','failed')");
    expect(pending.rows[0].count).toBe("0");
    const start=performance.now();
    const inserted=await Promise.all(Array.from({length:120},(_,i)=>enqueueTransactionalEmail(message(i%60))));
    expect(inserted.filter(Boolean)).toHaveLength(60);
    const deliveries=await Promise.all(Array.from({length:6},()=>processEmailOutbox(10,accept)));
    expect(deliveries.every(Boolean)).toBe(true);
    expect(sent.size).toBe(60);
    const totals=await db.query("select count(*) n from auth.email_outbox where idempotency_key like $1 and status='sent' and attempts=1 and locked_until is null and lease_id is null",[run+"-%"]);
    expect(totals.rows[0].n).toBe("60");
    console.info("Synthetic mail burst ms",Math.round(performance.now()-start));
    const queue=(i:number)=>enqueueTransactionalEmail(message(i));
    const expire=(i:number)=>db.query("update auth.email_outbox set locked_until=now()-interval '1 second' where idempotency_key=$1",[message(i).idempotencyKey]);
    for(const i of [61,62]){
      await queue(i);
      const key=message(i).idempotencyKey;
      const stale=await processEmailOutbox(1,{provider:"synthetic",send:async()=>{
        await expire(i);
        const recovered=await processEmailOutbox(1,accept,key);
        expect(recovered).toBe(true);
        return i===61?{ok:true,provider:"old",messageId:"stale"}:{ok:false,provider:"old",errorCode:"STALE",errorClass:"permanent"};
      }},key);
      expect(stale).toBe(false);
      expect(await receipt(i)).toMatchObject({status:"sent",provider_message_id:key,attempts:2,lease_id:null});
    }
    await queue(63);
    await db.query("update auth.email_outbox set max_attempts=1 where idempotency_key=$1",[message(63).idempotencyKey]);
    await db.query("select count(*) from auth.claim_email_batch(1,$1)",[message(63).idempotencyKey]);
    await expire(63);
    await processEmailOutbox(1,accept);
    expect(await receipt(63)).toMatchObject({status:"dead_letter",last_error_code:"LEASE_EXPIRED",lease_id:null});
    await queue(64);
    await queue(65);
    expect(await processEmailOutbox(1,accept,message(65).idempotencyKey)).toBe(true);
    expect((await receipt(64)).status).toBe("queued");
    expect((await receipt(65)).status).toBe("sent");
    expect(await processEmailOutbox(1,{provider:"synthetic",send:async()=>({ok:false,provider:"synthetic",errorClass:"transient",errorCode:"HTTP_429",retryAfterSeconds:90})})).toBe(false);
    expect(await receipt(64)).toMatchObject({status:"failed",attempts:1,delayed:true,lease_id:null});
    await processEmailOutbox(1,accept);
    expect((await receipt(64)).attempts).toBe(1);
    await db.query("update auth.email_outbox set next_attempt_at=now() where idempotency_key=$1",[message(64).idempotencyKey]);
    expect(await processEmailOutbox(1,accept)).toBe(true);
    expect(await receipt(64)).toMatchObject({status:"sent",attempts:2});
    const {processResendWebhookEvent}=await import("../../src/server/resend-webhook");
    await queue(71);
    const early=message(71).idempotencyKey;
    const event=(type:string,delta=0)=>({type,created_at:new Date(Date.now()+delta).toISOString(),data:{email_id:early}});
    const svix=randomUUID();
    expect(await processEmailOutbox(1,{provider:"resend",send:async()=>{
      await processResendWebhookEvent(svix,event("email.delivered",-2000));
      return {ok:true,provider:"resend",messageId:early};
    }},early)).toBe(true);
    const state=async()=>(await db.query("select delivery_status from auth.email_outbox where idempotency_key=$1",[early])).rows[0].delivery_status;
    expect(await state()).toBe("delivered");
    expect((await processResendWebhookEvent(svix,event("email.bounced"))).status).toBe("duplicate");
    await processResendWebhookEvent(randomUUID(),event("email.sent"));
    await processResendWebhookEvent(randomUUID(),event("email.failed",-4000));
    expect(await state()).toBe("delivered");
    await processResendWebhookEvent(randomUUID(),event("email.complained"));
    expect(await state()).toBe("complained");
    // An invitation nobody used gets one reminder with the same link, even when two workers look at once.
    const {stageInvitationReminders}=await import("../../src/server/email");
    const invitation=randomUUID(),link="https://app.example/auth/invitation#code=a&token=b&email=c";
    await db.query("insert into or_private.invitations(id,coach_id,email_digest,token_digest,expires_at,created_at) values ($1::uuid,$2,sha256($1::text::bytea),sha256($1::text::bytea),now()+interval '3 days',now()-interval '4 days')",[invitation,user]);
    await db.query("insert into auth.email_outbox(idempotency_key,kind,recipient_email,subject,body_text,status,delivery_status) values ($1,'invite','invited@example.invalid','s',$2,'sent','delivered')",["invitation:"+invitation,"x: "+link+"\n\ny"]);
    expect((await Promise.all([stageInvitationReminders(),stageInvitationReminders()])).reduce((a,b)=>a+b)).toBe(1);
    expect(await stageInvitationReminders()).toBe(0);
    const reminder=(await db.query("select recipient_email,body_text from auth.email_outbox where idempotency_key=$1",["invitation-reminder:"+invitation])).rows[0];
    expect(reminder.recipient_email).toBe("invited@example.invalid");
    expect(reminder.body_text).toContain(link+"\n");
  } finally {await db.end();await pool.end();}
});
