import "server-only";
import { matchedCounter } from "./otp.mjs";
import { cookies, headers } from "next/headers";
import { randomUUID, createHash } from "node:crypto";
import { withRequestContext, type RequestContext } from "@/lib/cloudsql-client";
import { signSessionCookie, verifySessionCookie, sessionCookieOptions } from "@/lib/auth/session";
import { verifyPassword as legacyPassword } from "@/lib/auth/password";
import { mac, passwordHash, verifyPassword, verified, signed } from "./credentials.mjs";
import { deliverAuthEmailById } from "./email";

const identity = { uid:null, role:"or_identity" } as const;
const lifetime = 8*3600;
const options = (maxAge:number) => ({
  path:"/", httpOnly:true, sameSite:"lax" as const, maxAge,
  secure:process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? true,
});
const validUser = "u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())";
const unavailable = { error:{message:"unavailable"} };
const ok = { error:null };

export function sameOrigin(request:Request) {
  const expected = process.env.APP_ORIGIN ?? process.env.NEXT_PUBLIC_APP_URL;
  return !!expected && request.headers.get("origin") === new URL(expected).origin;
}

export async function requestIdentity() {
  const store = await cookies();
  async function user() {
    const id = verifySessionCookie(store.get("or_session")?.value)?.sessionId;
    if (!id) return null;
    return withRequestContext(identity,async db=>{
      const r = await db.query<{id:string;email:string;factor_at:Date|null}>(`
        select u.id,u.email,case when s.aal='aal2' then s.factor_at end as factor_at from auth.sessions s join auth.users u on u.id=s.user_id
        where s.id=$1 and s.not_after>now() and s.revoked_at is null and s.aal in ('aal1','aal2') and ${validUser}`,[id]);
      return r.rows[0] ? {...r.rows[0],session_id:id} : null;
    });
  }
  async function context():Promise<RequestContext> {
    return contextFor(await user());
  }
  function contextFor(u:Awaited<ReturnType<typeof user>>):RequestContext {
    return u ? {uid:u.id,role:"authenticated",claims:{sub:u.id,session_id:u.session_id,aal:u.factor_at?"aal2":"aal1",amr:u.factor_at?[{method:"totp",timestamp:Math.floor(+u.factor_at/1000)}]:[],role:"authenticated"}} : {uid:null,role:"anon"};
  }
  async function allowed(email:string, purpose:string) {
    const h = await headers();
    const source = h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
    return withRequestContext(identity,async db=>{
      for (const [value,limit] of [[email,12],[source,100]] as const) {
        const r = await db.query(`insert into auth.or_throttle as t values($1,1,now()+interval '10 minutes')
          on conflict(fingerprint) do update set attempts=case when t.until_at<now() then 1 else t.attempts+1 end,
          until_at=case when t.until_at<now() then excluded.until_at else t.until_at end returning attempts`,[mac(purpose+limit,value)]);
        if (r.rows[0].attempts>limit) return false;
      }
      return true;
    });
  }
  async function stepUp(code:string) {
    const u=await user();
    if(!u || u.id!==process.env.OWNER_TOTP_USER_ID || !await allowed(u.id,"owner-factor")) return false;
    const step=matchedCounter(process.env.OWNER_TOTP_SECRET,code);
    if(step===null) return false;
    const id=randomUUID();
    const expiry=await withRequestContext(identity,async db=>(await db.query<{expires:Date|null}>(
      "select auth.rotate_owner_session($1,$2,$3) as expires",[u.session_id,id,step])).rows[0]?.expires);
    if(!expiry) return false;
    store.set("or_session",signSessionCookie(id,expiry),sessionCookieOptions(expiry));
    return true;
  }
  async function signOut() {
    const id=verifySessionCookie(store.get("or_session")?.value)?.sessionId;
    if(id) await withRequestContext(identity,db=>db.query("update auth.sessions set revoked_at=now(),not_after=now() where id=$1",[id]));
    store.set("or_session","",options(0));
    store.set("or_recovery","",options(0));
    return ok;
  }
  async function signInWithPassword({email,password}:{email:string;password:string}) {
    email=email.trim().toLowerCase();
    if (!email || email.length>254 || !password || password.length>1024 || !await allowed(email,"login")) return unavailable;
    const credential = await withRequestContext(identity,async db=>(await db.query(
      `select u.id,u.password_hash from auth.users u
       where lower(u.email)=$1 and ${validUser}`,[email])).rows[0]);
    const matches=await verifyPassword(password,credential?.password_hash);
    if (!credential || !(matches || await legacyPassword(password,credential.password_hash))) return unavailable;
    const id=randomUUID();
    const created=await withRequestContext(identity,async db=>{
      const locked=await db.query(`select 1 from auth.users u where u.id=$1 and u.password_hash=$2 and ${validUser} for update`,[credential.id,credential.password_hash]);
      if (!locked.rowCount) return false;
      await db.query(`insert into auth.sessions(id,user_id,aal,not_after,created_at,updated_at)
        values($1,$2,'aal1',now()+$3*interval '1 second',now(),now())`,[id,credential.id,lifetime]);
      return true;
    });
    if(!created) return unavailable;
    await signOut();
    const expires=new Date(Date.now()+lifetime*1000);
    store.set("or_session",signSessionCookie(id,expires),sessionCookieOptions(expires));
    return ok;
  }
  // The approved delivery worker can sign a pending request UUID with the
  // recovery domain. No raw reset token is returned to the requester or logged.
  async function resetPasswordForEmail(email:string) {
    email=email.trim().toLowerCase();
    const id=randomUUID();
    const digest=createHash("sha256").update(signed("recovery",id)).digest("hex");
    if(email.length<=254 && await allowed(email,"recovery")) {
      const inserted = await withRequestContext(identity,db=>db.query(
        `insert into auth.password_reset_tokens(id,user_id,expires_at,token_hash)
         select $1,u.id,now()+interval '20 minutes',$3 from auth.users u
         where lower(u.email)=$2 and ${validUser} returning id`,[id,email,digest]));
      if (inserted.rows[0]?.id) await deliverAuthEmailById(id).catch(() => false);
    }
    return ok;
  }
  async function activate(email:string,token:string) {
    email=email.trim().toLowerCase();
    if(!email||email.length>254||!/^[a-f0-9]{64}$/.test(token)||!await allowed(email,"activate")) return;
    const id=randomUUID();
    const digest=createHash("sha256").update(signed("recovery",id)).digest("hex");
    await withRequestContext(identity,db=>db.query("select auth.queue_activation($1,$2,$3,$4)",[email,token,id,digest]));
    await deliverAuthEmailById(id).catch(() => false);
  }
  async function exchangeCodeForSession(code:string) {
    if (!verified("recovery",code)) return unavailable;
    store.set("or_recovery",code,options(1200));
    return ok;
  }
  async function updateUser({password}:{password:string}) {
    const token=store.get("or_recovery")?.value;
    const id=verified("recovery",token);
    if(!id || password.length<10 || password.length>1024) return unavailable;
    const hash=await passwordHash(password);
    const changed=await withRequestContext(identity,async db=>{
      const result=await db.query(`select r.user_id,r.invitation_id from auth.users c join auth.password_reset_tokens r on r.user_id=c.id
        where r.id=$1 and r.token_hash=$2 and c.deleted_at is null
          and (c.banned_until is null or c.banned_until<=now())
          and (r.invitation_id is not null or c.email_confirmed_at is not null) for update of c`,[id,createHash("sha256").update(token!).digest("hex")]);
      const uid=result.rows[0]?.user_id;
      if(!uid) return false;
      const used=await db.query("update auth.password_reset_tokens set used_at=now() where id=$1 and used_at is null and expires_at>now()",[id]);
      if(!used.rowCount) return false;
      if(result.rows[0].invitation_id) await db.query("select auth.activate_relationship($1)",[id]);
      await db.query("update auth.password_reset_tokens set used_at=now() where user_id=$1 and used_at is null",[uid]);
      await db.query("update auth.users set password_hash=$2 where id=$1",[uid,hash]);
      await db.query("update auth.sessions set revoked_at=now(),not_after=now() where user_id=$1",[uid]);
      return true;
    });
    if(!changed) return unavailable;
    await signOut();
    return ok;
  }
  return {context,contextFor, auth:{stepUp,getUser:async()=>({data:{user:await user()}}),activate,signOut,signInWithPassword,resetPasswordForEmail,exchangeCodeForSession,updateUser}};
}
