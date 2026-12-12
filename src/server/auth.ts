import "server-only";
import { cookies, headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { withRequestContext, type RequestContext } from "@/lib/cloudsql-client";
import { mac, passwordHash, verifyPassword, verified, signed } from "./credentials.mjs";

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
  const expected = process.env.NEXT_PUBLIC_APP_URL;
  return !!expected && request.headers.get("origin") === new URL(expected).origin;
}

export async function requestIdentity() {
  const store = await cookies();
  async function user() {
    const id = verified("session",store.get("or_session")?.value);
    if (!id) return null;
    return withRequestContext(identity,async db=>{
      const r = await db.query<{id:string;email:string}>(`
        select u.id,u.email from auth.sessions s join auth.users u on u.id=s.user_id
        where s.id=$1 and s.not_after>now() and s.aal='aal1' and ${validUser}`,[id]);
      return r.rows[0] ? {...r.rows[0],session_id:id} : null;
    });
  }
  async function context():Promise<RequestContext> {
    const u = await user();
    return u ? {uid:u.id,role:"authenticated",claims:{sub:u.id,session_id:u.session_id,aal:"aal1",role:"authenticated"}} : {uid:null,role:"anon"};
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
  async function signOut() {
    const id=verified("session",store.get("or_session")?.value);
    if(id) await withRequestContext(identity,db=>db.query("update auth.sessions set not_after=now() where id=$1",[id]));
    store.set("or_session","",options(0));
    store.set("or_recovery","",options(0));
    return ok;
  }
  async function signInWithPassword({email,password}:{email:string;password:string}) {
    email=email.trim().toLowerCase();
    if (!email || email.length>254 || !password || password.length>1024 || !await allowed(email,"login")) return unavailable;
    const credential = await withRequestContext(identity,async db=>(await db.query(
      `select u.id,c.password_hash from auth.users u join auth.or_credentials c on c.user_id=u.id
       where lower(u.email)=$1 and ${validUser}`,[email])).rows[0]);
    if (!await verifyPassword(password,credential?.password_hash) || !credential) return unavailable;
    const id=randomUUID();
    const created=await withRequestContext(identity,async db=>{
      const locked=await db.query("select 1 from auth.or_credentials where user_id=$1 and password_hash=$2 for update",[credential.id,credential.password_hash]);
      if (!locked.rowCount) return false;
      await db.query(`insert into auth.sessions(id,user_id,aal,not_after,created_at,updated_at)
        values($1,$2,'aal1',now()+$3*interval '1 second',now(),now())`,[id,credential.id,lifetime]);
      return true;
    });
    if(!created) return unavailable;
    await signOut();
    store.set("or_session",signed("session",id),options(lifetime));
    return ok;
  }
  // The approved delivery worker can sign a pending request UUID with the
  // recovery domain. No raw reset token is returned to the requester or logged.
  async function resetPasswordForEmail(email:string) {
    email=email.trim().toLowerCase();
    if(email.length<=254 && await allowed(email,"recovery")) await withRequestContext(identity,db=>db.query(
      `insert into auth.or_recovery(id,user_id,expires_at)
       select $1,u.id,now()+interval '20 minutes' from auth.users u join auth.or_credentials c on c.user_id=u.id
       where lower(u.email)=$2 and ${validUser}`,[randomUUID(),email]));
    return ok;
  }
  async function exchangeCodeForSession(code:string) {
    if (!verified("recovery",code)) return unavailable;
    store.set("or_recovery",code,options(1200));
    return ok;
  }
  async function updateUser({password}:{password:string}) {
    const id=verified("recovery",store.get("or_recovery")?.value);
    if(!id || password.length<10 || password.length>1024) return unavailable;
    const hash=await passwordHash(password);
    const changed=await withRequestContext(identity,async db=>{
      const result=await db.query(`select c.user_id from auth.or_credentials c join auth.or_recovery r using(user_id)
        where r.id=$1 for update of c`,[id]);
      const uid=result.rows[0]?.user_id;
      if(!uid) return false;
      const used=await db.query("update auth.or_recovery set used_at=now() where id=$1 and used_at is null and expires_at>now()",[id]);
      if(!used.rowCount) return false;
      await db.query("update auth.or_recovery set used_at=now() where user_id=$1 and used_at is null",[uid]);
      await db.query("update auth.or_credentials set password_hash=$2,changed_at=now() where user_id=$1",[uid,hash]);
      await db.query("update auth.sessions set not_after=now() where user_id=$1",[uid]);
      return true;
    });
    if(!changed) return unavailable;
    await signOut();
    return ok;
  }
  return {context, auth:{getUser:async()=>({data:{user:await user()}}),signOut,signInWithPassword,resetPasswordForEmail,exchangeCodeForSession,updateUser}};
}
