import {appOrigin,appOrigins} from "./app-origin";
import {areaOf} from "@/lib/auth/next";
import "server-only";
import { cache } from "react";
import { matchedCounter } from "./otp.mjs";
import { cookies, headers } from "next/headers";
import { randomUUID, createHash } from "node:crypto";
import { withRequestContext, type RequestContext } from "@/lib/cloudsql-client";
import { SESSION_COOKIE_NAME, signSessionCookie, verifySessionCookie, sessionCookieOptions } from "@/lib/auth/session";
import { verifyPassword as legacyPassword } from "@/lib/auth/password";
import { isValidPassword } from "@/lib/auth/password-policy";
import { boundedCredentialWork, mac, needsRehash, passwordHash, verifyPassword, verified, signed,provesInvitation} from "./credentials.mjs";
import { stageAuthEmail, stageEmailChange, stageRegistration, deliverAuthEmailById, deliverEmailChange, deliverRegistration, deliverExistingAccountNotice, deliverSecurityNotice } from "./email";
import { countPasskeys, creationOptions, passkeyOwner, removePasskeys, savePasskey, signInOptions } from "./passkeys";
import { newSeed, openSeed, otpauthUri, sealSeed } from "./factor.mjs";
import { clientAddress } from "./http";

const identity = { uid:null, role:"or_identity" } as const;
const lifetime = 8*3600;
const options = (maxAge:number) => ({
  path:"/", httpOnly:true, sameSite:"lax" as const, maxAge,
  secure:appOrigin()?.startsWith("https://") ?? true,
});
const validUser = "u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())";
// An operator-issued temporary password that expired unused signs nothing in and keeps no session alive.
const liveCredential = "not (u.password_change_required and u.password_expires_at is not null and u.password_expires_at<=now())";
/** One browser can hold a coach account and a trainee account together: each role has its own cookie. */
export type Area = "coach" | "trainee";
const slots:Record<Area,string> = { coach:"or_coach", trainee:SESSION_COOKIE_NAME };
const other = (role:Area):Area => role==="coach"?"trainee":"coach";
const isArea = (v:unknown):v is Area => v==="coach"||v==="trainee";
const sha256 = (v:string) => createHash("sha256").update(v).digest("hex");
export type RegisterResult = "sent" | "delivery_failed" | "unavailable";
const unavailable = { error:{message:"unavailable"} };
const ok = { error:null };

export function sameOrigin(request:Request) {
  const origin = request.headers.get("origin");
  return !!appOrigin() && !!origin && appOrigins().includes(origin);
}

// Read once per page render. React keeps nothing between requests, and nothing at all in server actions and route
// handlers, so a revoked session stops at the next request and an action sees its own changes.
const sessionUser = cache((id:string)=>withRequestContext(identity,async db=>{
  const r = await db.query<{id:string;email:string;role:Area;factor_at:Date|null;must_change_password:boolean;not_after:Date}>(`
    select s.not_after,u.id,u.email,auth.account_role(u.id) as role,case when s.aal='aal2' then s.factor_at end as factor_at,u.password_change_required as must_change_password from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=$1 and s.not_after>now() and s.revoked_at is null and s.aal in ('aal1','aal2') and ${validUser} and ${liveCredential}`,[id]);
  return r.rows[0] ? {...r.rows[0],session_id:id} : null;
},{readOnly:true}));

/** The area this request works in. Pages are named by src/proxy.ts; an API call is named by the page that made it.
 *  This only selects which of the visitor's own signed cookies is read. It grants nothing. */
async function requestArea():Promise<{area:Area|null;exact:boolean}> {
  const h=await headers();
  const named=h.get("x-or-area");
  if(isArea(named)) return {area:named,exact:true};
  const from=h.get("referer");
  const path=from&&URL.canParse(from)?new URL(from).pathname:"";
  return {area:areaOf(path),exact:false};
}

/** `wanted`: the area to act for, when the caller already knows it better than the address does. */
export async function requestIdentity(wanted?:Area) {
  const store = await cookies();
  async function live() {
    const ids=[slots.coach,slots.trainee].map(name=>verifySessionCookie(store.get(name)?.value)?.sessionId);
    return (await Promise.all(ids.map(id=>id?sessionUser(id):null))).filter(u=>u!==null);
  }
  // Inside an area only an account of that role counts as signed in; elsewhere, whichever is connected.
  async function user() {
    const {area,exact}=wanted?{area:wanted,exact:true}:await requestArea();
    const all=await live();
    return all.find(u=>u.role===area) ?? (exact?null:all[0]) ?? null;
  }
  const revoke=(id:string)=>withRequestContext(identity,db=>db.query("update auth.sessions set revoked_at=now(),not_after=now() where id=$1",[id]));
  /** Keep a new session in its role's cookie. A session of the other role found there moves to its own cookie. */
  async function keep(role:Area,id:string,expires:Date) {
    const held=verifySessionCookie(store.get(slots[role])?.value);
    if(held && (await sessionUser(held.sessionId))?.role===other(role))
      store.set(slots[other(role)],store.get(slots[role])!.value,sessionCookieOptions(held.expiresAt));
    store.set(slots[role],signSessionCookie(id,expires),sessionCookieOptions(expires));
  }
  // A signed-in account that still has its operator-issued temporary password gets no data access until it
  // chooses its own password (only the account page's password form works; see requireCoach).
  async function context():Promise<RequestContext> {
    const u=await user();
    return contextFor(u?.must_change_password ? null : u);
  }
  function contextFor(u:Awaited<ReturnType<typeof user>>):RequestContext {
    return u ? {uid:u.id,role:"authenticated",claims:{sub:u.id,session_id:u.session_id,aal:u.factor_at?"aal2":"aal1",amr:u.factor_at?[{method:"totp",timestamp:Math.floor(+u.factor_at/1000)}]:[],role:"authenticated"}} : {uid:null,role:"anon"};
  }
  async function allowed(email:string, purpose:string, perValue=12, perSource=100) {
    const h = await headers();
    const source = clientAddress(h);
    return withRequestContext(identity,async db=>{
      for (const [value,limit] of [[email,perValue],[source,perSource]] as const) {
        const r = await db.query(`insert into auth.or_throttle as t values($1,1,now()+interval '10 minutes')
          on conflict(fingerprint) do update set attempts=case when t.until_at<now() then 1 else t.attempts+1 end,
          until_at=case when t.until_at<now() then excluded.until_at else t.until_at end returning attempts`,[mac(purpose+limit,value)]);
        if (r.rows[0].attempts>limit) return false;
      }
      return true;
    });
  }
  // The account's own enrolled authenticator (auth.totp_factors). The former shared OWNER_TOTP_SECRET seed is not
  // read: it was exposed, so it must authorise nothing. Owner status is enforced in auth.rotate_owner_session.
  async function factorSeed(uid:string, confirmed:boolean) {
    const row=await withRequestContext(identity,async db=>(await db.query<{secret_box:string;confirmed_at:Date|null}>(
      "select secret_box,confirmed_at from auth.totp_factors where user_id=$1",[uid])).rows[0]);
    if(!row || (confirmed && !row.confirmed_at) || (!confirmed && row.confirmed_at)) return null;
    return openSeed(row.secret_box,uid) as string|null;
  }
  async function stepUp(code:string) {
    const u=await user();
    if(!u || !/^[0-9]{6}$/.test(code) || !await allowed(u.id,"owner-factor")) return false;
    const step=matchedCounter(await factorSeed(u.id,true),code);
    if(step===null) return false;
    const id=randomUUID();
    const expiry=await withRequestContext(identity,async db=>(await db.query<{expires:Date|null}>(
      "select auth.rotate_owner_session($1,$2,$3) as expires",[u.session_id,id,step])).rows[0]?.expires);
    if(!expiry) return false;
    await keep(u.role,id,expiry);
    return true;
  }
  /** Sign this browser out of one role: the one given, or the account this request works as. The other stays. */
  async function signOut(role?:Area) {
    role??=(await user())?.role;
    for(const name of [slots.coach,slots.trainee]) {
      const held=verifySessionCookie(store.get(name)?.value)?.sessionId;
      const account=held?await sessionUser(held):null;
      if(account && account.role!==role) continue;
      if(held) await revoke(held);
      store.set(name,"",options(0));
    }
    store.set("or_recovery","",options(0));
    store.set("or_mfa","",options(0));
    return ok;
  }
  /** Sign this browser in to an account that has just proved itself, so it is not asked again. An authenticator still
   *  has its say, unless this browser already passed it. Null when the account may not sign in. */
  async function beginSession(uid:string, factorPassed=false):Promise<{factor:boolean;role:Area}|null> {
    const id=randomUUID();
    const row=await withRequestContext(identity,async db=>(await db.query<{aal:string;role:Area}>(
      `insert into auth.sessions(id,user_id,aal,not_after,created_at,updated_at)
       select $1,u.id,k.aal,now()+case when k.aal='aal1' then $3 else 300 end*interval '1 second',now(),now()
       from auth.users u cross join lateral (select case when not $4 and auth.requires_login_factor(u.id) then 'mfa_pending' else 'aal1' end as aal) k
       where u.id=$2 and ${validUser} returning aal,auth.account_role(user_id) as role`,[id,uid,lifetime,factorPassed])).rows[0]);
    if(!row) return null;
    await signOut(row.role);
    const factor=row.aal==="mfa_pending";
    const expires=new Date(Date.now()+(factor?300:lifetime)*1000);
    if(factor) store.set("or_mfa",signSessionCookie(id,expires),sessionCookieOptions(expires));
    else await keep(row.role,id,expires);
    return {factor,role:row.role};
  }
  async function signInWithPassword({email,password}:{email:string;password:string}):Promise<{error:null|{message:string};factor?:boolean;role?:Area}> {
    email=email.trim().toLowerCase();
    if (!email || email.length>254 || !password || password.length>1024 || !await allowed(email,"login")) return unavailable;
    const credential = await withRequestContext(identity,async db=>(await db.query<{id:string;password_hash:string|null;temp_expired:boolean;factor:boolean;role:Area}>(
      `select u.id,u.password_hash,auth.account_role(u.id) as role,not (${liveCredential}) as temp_expired,auth.requires_login_factor(u.id) as factor
       from auth.users u
       where lower(u.email)=$1 and ${validUser}`,[email])).rows[0]);
    // credential_busy (bounded derivation work, see credentials.mjs) is answered like any other failed sign-in.
    const matches=await verifyPassword(password,credential?.password_hash ?? "").catch(()=>null);
    if (matches===null) return unavailable;
    const legacy=!matches && !!credential && await boundedCredentialWork(()=>legacyPassword(password,credential.password_hash ?? "")).catch(()=>null);
    if (legacy===null) return unavailable;
    if (!credential || !(matches || legacy)) return unavailable;
    // A verified pre-s1 hash is replaced with the current format (best effort; the sign-in does not depend on it).
    const upgraded=legacy && needsRehash(credential.password_hash) ? await passwordHash(password).catch(()=>null) : null;
    // Only reported after the password itself was verified, so it reveals nothing to someone without it.
    if (credential.temp_expired) return {error:{message:"temporary_expired"}};
    const id=randomUUID();
    const pending=credential.factor;
    const ttl=pending?300:lifetime;
    const created=await withRequestContext(identity,async db=>{
      const locked=await db.query(`select 1 from auth.users u where u.id=$1 and u.password_hash=$2 and ${validUser} for update`,[credential.id,credential.password_hash]);
      if (!locked.rowCount) return false;
      await db.query(`insert into auth.sessions(id,user_id,aal,not_after,created_at,updated_at)
        values($1,$2,$4,now()+$3*interval '1 second',now(),now())`,[id,credential.id,ttl,pending?"mfa_pending":"aal1"]);
      if (upgraded) await db.query("update auth.users set password_hash=$3 where id=$1 and password_hash=$2",[credential.id,credential.password_hash,upgraded]);
      return true;
    });
    if(!created) return unavailable;
    const {role}=credential;
    await signOut(role);
    const expires=new Date(Date.now()+ttl*1000);
    if (pending) { store.set("or_mfa",signSessionCookie(id,expires),sessionCookieOptions(expires)); return {error:null,factor:true,role}; }
    await keep(role,id,expires);
    return {error:null,role};
  }
  /** Second sign-in step for a trainee who enrolled an authenticator. */
  async function completeFactorLogin(code:string) {
    const pendingId=verifySessionCookie(store.get("or_mfa")?.value)?.sessionId;
    if(!pendingId) return "expired" as const;
    if(!/^[0-9]{6}$/.test(code)) return "wrong" as const;
    const uid=await withRequestContext(identity,async db=>(await db.query<{user_id:string}>(
      "select user_id from auth.sessions where id=$1 and aal='mfa_pending' and revoked_at is null and not_after>now()",[pendingId])).rows[0]?.user_id);
    if(!uid) { store.set("or_mfa","",options(0)); return "expired" as const; }
    if(!await allowed(uid,"login-factor",8,100)) return "throttled" as const;
    const step=matchedCounter(await factorSeed(uid,true),code);
    if(step===null) return "wrong" as const;
    const id=randomUUID();
    const expiry=await withRequestContext(identity,async db=>(await db.query<{expires:Date|null}>(
      "select auth.complete_factor_login($1,$2,$3,$4) as expires",[pendingId,id,step,lifetime])).rows[0]?.expires);
    if(!expiry) return "wrong" as const;
    store.set("or_mfa","",options(0));
    await signOut("trainee"); // only trainees enrol a sign-in authenticator (auth.requires_login_factor)
    await keep("trainee",id,expiry);
    return "ok" as const;
  }
  function factorPending() { return !!verifySessionCookie(store.get("or_mfa")?.value); }
  // ---- self-service registration (gate checked by the caller; see src/server/registration.ts) ----------------
  /** Queue a registration and email its verification link. The visitor sees the same answer whether or not the
   *  address already has an account (that address receives a notice instead of a link). */
  async function register(input:{name:string;email:string;password:string;notice:string}):Promise<RegisterResult> {
    const email=input.email.trim().toLowerCase();
    const name=input.name.trim().replace(/\s+/g," ");
    if(!isValidPassword(input.password)) return "unavailable";
    if(!await allowed(email,"register",6,30)) return "sent";
    const hash=await passwordHash(input.password).catch(()=>null);
    if(!hash) return "unavailable";
    const id=randomUUID();
    const outcome=await withRequestContext(identity,async db=>{
      const result=(await db.query<{r:string}>(
      "select auth.begin_registration($1,$2,$3,$4,$5,$6) as r",[id,email,name,hash,sha256(signed("registration",id)),input.notice])).rows[0]?.r;
      if(result==="queued") await stageRegistration(db,id);
      return result;
    });
    if(outcome==="unavailable") return "unavailable";
    if(outcome==="queued") return (await deliverRegistration(id).catch(()=>false)) ? "sent" : "delivery_failed";
    if(outcome==="exists") return (await deliverExistingAccountNotice(email).catch(()=>false)) ? "sent" : "delivery_failed";
    return "sent";
  }
  async function resendRegistration(emailInput:string):Promise<RegisterResult> {
    const email=emailInput.trim().toLowerCase();
    if(email.length>254 || !await allowed(email,"register-resend",4,30)) return "sent";
    const id=randomUUID();
    const queued=await withRequestContext(identity,async db=>{
      const result=(await db.query<{r:boolean}>(
      "select auth.resend_registration($1,$2,$3) as r",[id,email,sha256(signed("registration",id))])).rows[0]?.r;
      if(result) await stageRegistration(db,id,true);
      return result;
    });
    if(!queued) return "sent";
    return (await deliverRegistration(id).catch(()=>false)) ? "sent" : "delivery_failed";
  }
  /** Verify the emailed link, create the account and sign it in. */
  async function completeRegistration(code:string) {
    const id=verified("registration",code);
    if(!id) return false;
    const sid=randomUUID();
    const uid=await withRequestContext(identity,async db=>(await db.query<{uid:string|null}>(
      "select auth.complete_registration($1,$2,$3,$4) as uid",[id,sha256(code),sid,lifetime])).rows[0]?.uid);
    if(!uid) return false;
    await signOut("trainee");
    await keep("trainee",sid,new Date(Date.now()+lifetime*1000));
    return true;
  }
  // The approved delivery worker can sign a pending request UUID with the
  // recovery domain. No raw reset token is returned to the requester or logged.
  async function resetPasswordForEmail(email:string) {
    email=email.trim().toLowerCase();
    const id=randomUUID();
    const digest=createHash("sha256").update(signed("recovery",id)).digest("hex");
    if(email.length<=254 && await allowed(email,"recovery")) {
      const inserted = await withRequestContext(identity,async db=>{
        const receipt=await db.query(
        `insert into auth.password_reset_tokens(id,user_id,expires_at,token_hash)
         select $1,u.id,now()+interval '20 minutes',$3 from auth.users u
         where lower(u.email)=$2 and ${validUser} returning id`,[id,email,digest]);
        if(receipt.rowCount) await stageAuthEmail(db,id);
        return receipt;
      });
      if (inserted.rows[0]?.id) await deliverAuthEmailById(id).catch(() => false);
    }
    return ok;
  }
  async function activate(email:string,token:string) {
    email=email.trim().toLowerCase();
    if(!email||email.length>254||!/^[a-f0-9]{64}$/.test(token)||!await allowed(email,"activate")) return;
    const id=randomUUID();
    const digest=createHash("sha256").update(signed("recovery",id)).digest("hex");
    await withRequestContext(identity,async db=>{
      await db.query("select auth.queue_activation($1,$2,$3,$4)",[email,token,id,digest]);
      await stageAuthEmail(db,id);
    });
    await deliverAuthEmailById(id).catch(() => false);
  }
  /** The invitation was opened from the invited mailbox, so its address is proved: straight on, without a second message. */
  async function openInvitation(email:string,token:string,proof:string):Promise<"password"|"account"|null> {
    email=email.trim().toLowerCase();
    if(!email||email.length>254||!provesInvitation(email,token,proof)||!await allowed(email,"activate")) return null;
    const id=randomUUID(), code=signed("recovery",id);
    const next=await withRequestContext(identity,async db=>{
      await db.query("select auth.queue_activation($1,$2,$3,$4)",[email,token,id,createHash("sha256").update(code).digest("hex")]);
      // Used right here: mark it delivered so that the mail worker does not send it as well.
      if((await db.query("update auth.password_reset_tokens set delivered_at=now() where id=$1",[id])).rowCount) return "password" as const;
      const known=await db.query(`select 1 from auth.users u where lower(u.email)=$1 and u.password_hash is not null and ${validUser}`,[email]);
      return known.rowCount ? "account" as const : null;
    });
    if(next==="password") store.set("or_recovery",code,options(1200));
    return next;
  }
  /** What the pending one-use link is for, without consuming it: first-time activation (no password yet) or reset. */
  async function recoveryKind() {
    const token=store.get("or_recovery")?.value;
    const id=verified("recovery",token);
    if(!id) return null;
    const row=await withRequestContext(identity,async db=>(await db.query<{has_password:boolean}>(
      `select (u.password_hash is not null) as has_password from auth.password_reset_tokens r join auth.users u on u.id=r.user_id
       where r.id=$1 and r.token_hash=$2 and r.used_at is null and r.expires_at>now() and u.deleted_at is null`,
      [id,createHash("sha256").update(token!).digest("hex")])).rows[0]);
    return row ? (row.has_password ? "reset" as const : "activation" as const) : null;
  }
  async function exchangeCodeForSession(code:string) {
    if (!verified("recovery",code)) return unavailable;
    store.set("or_recovery",code,options(1200));
    return ok;
  }
  /** Set the password from a one-use link and continue signed in: the link and the new password were just proved. */
  async function updateUser({password}:{password:string}):Promise<{error:null|{message:string};session?:{factor:boolean;role:Area}|null}> {
    const token=store.get("or_recovery")?.value;
    const id=verified("recovery",token);
    if(!id || !isValidPassword(password)) return unavailable;
    const hash=await passwordHash(password).catch(()=>null);
    if(!hash) return unavailable;
    const changed=await withRequestContext(identity,async db=>{
      const result=await db.query(`select r.user_id,r.invitation_id from auth.users c join auth.password_reset_tokens r on r.user_id=c.id
        where r.id=$1 and r.token_hash=$2 and c.deleted_at is null
          and (c.banned_until is null or c.banned_until<=now())
          and (r.invitation_id is not null or c.email_confirmed_at is not null) for update of c`,[id,createHash("sha256").update(token!).digest("hex")]);
      const uid=result.rows[0]?.user_id;
      if(!uid) return null;
      const used=await db.query("update auth.password_reset_tokens set used_at=now() where id=$1 and used_at is null and expires_at>now()",[id]);
      if(!used.rowCount) return null;
      if(result.rows[0].invitation_id) await db.query("select auth.activate_relationship($1)",[id]);
      await db.query("update auth.password_reset_tokens set used_at=now() where user_id=$1 and used_at is null",[uid]);
      await db.query("update auth.users set password_hash=$2,password_change_required=false where id=$1",[uid,hash]);
      await db.query("update auth.sessions set revoked_at=now(),not_after=now() where user_id=$1",[uid]);
      return uid as string;
    });
    if(!changed) return unavailable;
    store.set("or_recovery","",options(0));
    return {error:null,session:await beginSession(changed)};
  }
  // ---- authenticated account management -------------------------------------------------------------------
  async function credential(uid:string) {
    return withRequestContext(identity,async db=>(await db.query<{password_hash:string|null;email:string}>(
      `select u.password_hash,u.email from auth.users u where u.id=$1 and ${validUser}`,[uid])).rows[0]);
  }
  async function checkPassword(uid:string, password:string) {
    if(!password || password.length>1024 || !await allowed(uid,"reauth")) return "throttled_or_invalid" as const;
    const c=await credential(uid);
    if(!c?.password_hash) return "wrong" as const;
    const matches=await verifyPassword(password,c.password_hash).catch(()=>null);
    if(matches===null) return "throttled_or_invalid" as const;
    if(matches) return "ok" as const;
    const legacy=await boundedCredentialWork(()=>legacyPassword(password,c.password_hash ?? "")).catch(()=>null);
    if(legacy===null) return "throttled_or_invalid" as const;
    return legacy ? "ok" as const : "wrong" as const;
  }
  /** Change the password of the signed-in account after re-verifying the current one. Every session of the
   *  account is revoked (other devices are signed out) and this browser receives a fresh session. */
  async function changePassword(current:string, next:string) {
    const u=await user();
    if(!u) return "signed_out" as const;
    if(!isValidPassword(next)) return "weak" as const;
    const check=await checkPassword(u.id,current);
    if(check!=="ok") return check;
    if(current===next) return "same" as const;
    const hash=await passwordHash(next).catch(()=>null);
    if(!hash) return "failed" as const;
    const id=randomUUID();
    const ok=await withRequestContext(identity,async db=>{
      const updated=await db.query(`update auth.users u set password_hash=$2,password_change_required=false where u.id=$1 and ${validUser}`,[u.id,hash]);
      if(!updated.rowCount) return false;
      await db.query("update auth.password_reset_tokens set used_at=now() where user_id=$1 and used_at is null",[u.id]);
      await db.query("update auth.sessions set revoked_at=now(),not_after=now() where user_id=$1 and revoked_at is null",[u.id]);
      await db.query(`insert into auth.sessions(id,user_id,aal,not_after,created_at,updated_at)
        values($1,$2,'aal1',now()+$3*interval '1 second',now(),now())`,[id,u.id,lifetime]);
      return true;
    });
    if(!ok) return "failed" as const;
    await keep(u.role,id,new Date(Date.now()+lifetime*1000));
    await deliverSecurityNotice(u.email,"password_changed").catch(()=>false);
    return "ok" as const;
  }
  /** Sign out every other device; this session stays. */
  async function signOutOthers() {
    const u=await user();
    if(!u) return 0;
    return withRequestContext(identity,async db=>(await db.query(
      "update auth.sessions set revoked_at=now(),not_after=now() where user_id=$1 and id<>$2 and revoked_at is null and not_after>now()",[u.id,u.session_id])).rowCount??0);
  }
  async function otherSessions() {
    const u=await user();
    if(!u) return 0;
    return withRequestContext(identity,async db=>Number((await db.query<{n:string}>(
      "select count(*) as n from auth.sessions where user_id=$1 and id<>$2 and revoked_at is null and not_after>now()",[u.id,u.session_id])).rows[0].n));
  }
  async function factorState() {
    const u=await user();
    if(!u) return {enrolled:false,pending:false};
    const row=await withRequestContext(identity,async db=>(await db.query<{confirmed_at:Date|null}>(
      "select confirmed_at from auth.totp_factors where user_id=$1",[u.id])).rows[0]);
    return {enrolled:!!row?.confirmed_at,pending:!!row && !row.confirmed_at};
  }
  /** Start (or restart) private authenticator enrolment. Needs the current password; replacing a confirmed
   *  authenticator additionally needs a valid code from it (verified step-up on this session). */
  async function beginFactor(password:string, replacing:boolean, stepUpActive:boolean) {
    const u=await user();
    if(!u) return {error:"signed_out" as const};
    const check=await checkPassword(u.id,password);
    if(check!=="ok") return {error:check};
    if(replacing && !stepUpActive) return {error:"step_up" as const};
    const seed=newSeed();
    const box=sealSeed(seed,u.id);
    const written=await withRequestContext(identity,async db=>(await db.query(
      `insert into auth.totp_factors as f(user_id,secret_box,confirmed_at) values($1,$2,null)
       on conflict(user_id) do update set secret_box=excluded.secret_box,confirmed_at=null,created_at=now()
       where f.confirmed_at is null or $3`,[u.id,box,replacing])).rowCount);
    if(!written) return {error:"step_up" as const};
    return {seed,uri:otpauthUri(seed)};
  }
  async function confirmFactor(code:string) {
    const u=await user();
    if(!u || !/^[0-9]{6}$/.test(code) || !await allowed(u.id,"factor-enrol")) return false;
    const seed=await factorSeed(u.id,false);
    if(matchedCounter(seed,code)===null) return false;
    return withRequestContext(identity,async db=>!!(await db.query(
      "update auth.totp_factors set confirmed_at=now() where user_id=$1 and confirmed_at is null",[u.id])).rowCount);
  }
  async function cancelFactor() {
    const u=await user();
    if(!u) return;
    await withRequestContext(identity,db=>db.query("delete from auth.totp_factors where user_id=$1 and confirmed_at is null",[u.id]));
  }
  /** Ask to move the sign-in address. Nothing changes until the new mailbox confirms within 30 minutes. */
  async function requestEmailChange(password:string, email:string) {
    const u=await user();
    if(!u) return "signed_out" as const;
    email=email.trim().toLowerCase();
    if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "invalid" as const;
    const check=await checkPassword(u.id,password);
    if(check!=="ok") return check;
    if(email===u.email.toLowerCase()) return "same" as const;
    const id=randomUUID();
    const digest=createHash("sha256").update(signed("email-change",id)).digest("hex");
    await withRequestContext(identity,async db=>{
      await db.query("update auth.email_changes set used_at=now() where user_id=$1 and used_at is null",[u.id]);
      // An address already in use gets no challenge, but the answer stays the same (no enumeration).
      await db.query(`insert into auth.email_changes(id,user_id,new_email,token_hash,expires_at)
        select $1,$2,$3,$4,now()+interval '30 minutes' where not exists(select 1 from auth.users where lower(email)=$3)`,[id,u.id,email,digest]);
      await stageEmailChange(db,id);
    });
    return (await deliverEmailChange(id).catch(()=>false)) ? "sent" as const : "sent_unverified" as const;
  }
  /** Confirm the new address. The browser that was signed in to this account stays signed in. Any other one signs in
   *  with the password: a mistyped address belongs to a stranger, and one press must not open the account to them. */
  async function applyEmailChange(code:string):Promise<{signedIn:boolean;email:string;role:Area}|null> {
    const id=verified("email-change",code);
    if(!id) return null;
    const before=await live();
    const changed=await withRequestContext(identity,async db=>(await db.query<{uid:string|null;role:Area}>(
      "select c.uid,auth.account_role(c.uid) as role from auth.apply_email_change($1,$2) as c(uid)",[id,createHash("sha256").update(code).digest("hex")])).rows[0]);
    if(!changed?.uid) return null;
    await signOut(changed.role);
    const signedIn=before.some(u=>u.id===changed.uid) && !!await beginSession(changed.uid,true);
    return {signedIn,email:(await credential(changed.uid))?.email??"",role:changed.role};
  }
  /** Remove the sign-in authenticator (trainee accounts only; the owner's is reset by the operator). */
  async function removeFactor(password:string) {
    const u=await user();
    if(!u) return "signed_out" as const;
    const check=await checkPassword(u.id,password);
    if(check!=="ok") return check;
    const removed=await withRequestContext(identity,async db=>(await db.query<{r:boolean}>("select auth.remove_trainee_factor($1) as r",[u.id])).rows[0]?.r);
    if(!removed) return "failed" as const;
    await deliverSecurityNotice(u.email,"factor_removed").catch(()=>false);
    return "ok" as const;
  }
  // ---- quick sign-in with the device's fingerprint, face or lock (src/server/passkeys.ts) ------------------
  /** Whether this browser has a key, so that the sign-in page offers it only where it works. Holds no identity. */
  const QUICK="or_quick";
  const quick={
    offered:()=>store.get(QUICK)?.value==="1",
    count:async()=>{const u=await user();return u?countPasskeys(u.id):0;},
    /** Adding a way in needs the password once, like every other change to how the account is opened. */
    async begin(password:string) {
      const u=await user();
      if(!u) return {error:"signed_out" as const};
      const check=await checkPassword(u.id,password);
      if(check!=="ok") return {error:check};
      const options=await creationOptions(u);
      return options?{options}:{error:"unavailable" as const};
    },
    async add(response:Parameters<typeof savePasskey>[1]) {
      const u=await user();
      if(!u || !await savePasskey(u,response)) return false;
      store.set(QUICK,"1",options(365*86400));
      await deliverSecurityNotice(u.email,"passkey_added").catch(()=>false);
      return true;
    },
    async remove() {
      const u=await user();
      if(u) await removePasskeys(u.id);
      store.set(QUICK,"",options(0));
    },
    challenge:async()=>await allowed("any","passkey",600,60)?signInOptions():null,
    /** The device checked the person before it signed, so nothing more is asked. */
    async signIn(response:Parameters<typeof passkeyOwner>[0]) {
      if(!await allowed("any","passkey-login",600,60)) return null;
      const uid=await passkeyOwner(response);
      return uid?beginSession(uid,true):null;
    },
  };
  return {context,contextFor,quick, account:{changePassword,signOutOthers,otherSessions,factorState,beginFactor,confirmFactor,cancelFactor,removeFactor,requestEmailChange,applyEmailChange},
    registration:{register,resendRegistration,completeRegistration},
    auth:{stepUp,recoveryKind,live,getUser:async()=>({data:{user:await user()}}),activate,openInvitation,signOut,signInWithPassword,completeFactorLogin,factorPending,resetPasswordForEmail,exchangeCodeForSession,updateUser}};
}
