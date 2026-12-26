// Node 24, synthetic GitHub Actions cluster only. Resolve just the few
// extensionless TypeScript imports used by the production mail worker.
import {registerHooks} from "node:module";
import {test} from "node:test";
import assert from "node:assert/strict";
import {fork} from "node:child_process";
import {once} from "node:events";
import {randomUUID} from "node:crypto";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

const runtime=isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL);
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(new URL(runtime).username,"or_runtime");
registerHooks({
  resolve(specifier,ctx,next) {
    const local=["./resend-webhook","./app-origin","./reminders","./move-mail","./group-mail","../lib/cloudsql-client","../lib/dates"];
    return next(local.includes(specifier)?specifier+".ts":specifier,ctx);
  }
});
const {enqueueTransactionalEmail,processEmailOutbox}=await import("../../src/server/email.ts");
const {pool}=await import("../../src/lib/cloudsql-client.ts");
const key=process.env.SYNTHETIC_JOB_KEY;
if(key) {
  assert.ok(process.send);
  assert.match(key,/^loss-[a-f0-9-]{36}$/);
  await processEmailOutbox(1,{provider:"synthetic",async send({idempotencyKey}) {
    assert.equal(idempotencyKey,key);
    // The synthetic receiver sees the key. Leave the worker between the
    // provider call and its database acknowledgement until the parent stops it.
    process.send(key);
    setTimeout(()=>process.exit(2),15000);
    return new Promise(()=>{});
  }},key);
  throw Error("expected the child to hold the lease");
} else {
  test("recover an abruptly terminated worker with one accepted transport key", {timeout:30000}, async t=>{
    const fixture=isolatedDatabase();
    assert.equal(new URL(fixture).port,new URL(runtime).port);
    const db=new Client({connectionString:fixture});
    await db.connect();
    t.after(async()=>{await pool.end();await db.end();});
    const job="loss-"+randomUUID();
    const query=sql=>db.query(sql,[job]);
    const state=async()=>(await query(`select status,attempts,lease_id is null unlocked,provider_message_id
      from auth.email_outbox where idempotency_key=$1`)).rows;
    const accepted=new Map();
    let calls=0;
    function accept(k) {
      assert.equal(k,job);
      calls++;
      if(!accepted.has(k)) accepted.set(k,randomUUID());
      return accepted.get(k);
    }
    assert.ok(await enqueueTransactionalEmail({kind:"security_notice",recipientEmail:"test@example.invalid",
      idempotencyKey:job,subject:"synthetic",bodyText:"worker recovery fixture"}));
    const child=fork(new URL(import.meta.url),[],{
      execArgv:["--conditions=react-server"],
      env:{GITHUB_ACTIONS:"true",OR_EPHEMERAL:"1",CLOUD_SQL_DATABASE_URL:runtime,SYNTHETIC_JOB_KEY:job},
      stdio:["ignore","ignore","ignore","ipc"]
    });
    const exited=once(child,"exit");
    try {
      const [seen]=await Promise.race([once(child,"message",{signal:AbortSignal.timeout(10000)}),
        exited.then(()=>{throw Error("worker exited before reaching transport");})]);
      const receipt=accept(seen);
      assert.deepEqual(await state(),[{status:"sending",attempts:1,unlocked:false,provider_message_id:null}]);
      assert.ok(child.kill("SIGKILL"));
      assert.deepEqual(await exited,[null,"SIGKILL"]);
      const transport={provider:"synthetic",async send({idempotencyKey}) {
        return {ok:true,provider:"synthetic",messageId:accept(idempotencyKey)};
      }};
      await processEmailOutbox(1,transport,job);
      assert.equal(calls,1,"a second worker must respect the unexpired lease");
      await query("update auth.email_outbox set locked_until=now()-interval '1 second' where idempotency_key=$1");
      await Promise.all([processEmailOutbox(1,transport,job),processEmailOutbox(1,transport,job)]);
      await processEmailOutbox(1,transport,job);
      assert.equal(calls,2);
      assert.equal(accepted.size,1);
      assert.deepEqual(await state(),[{status:"sent",attempts:2,unlocked:true,provider_message_id:receipt}]);
    } finally {
      if(child.exitCode===null&&!child.signalCode) child.kill("SIGKILL");
      await exited;
    }
  });
}
