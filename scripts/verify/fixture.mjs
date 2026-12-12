import {Client} from "pg";
import {createHmac,randomUUID} from "node:crypto";
import {pgData} from "../../src/server/pg-data.mjs";
import {passwordHash} from "../../src/server/credentials.mjs";
import {isolatedDatabase} from "./guard.mjs";

export const db=isolatedDatabase();
async function transaction(fn) {
  const client=new Client({connectionString:db});
  await client.connect();
  try {
    await client.query("BEGIN");
    const result=await fn(client);
    await client.query("COMMIT");
    return result;
  } catch(err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {await client.end();}
}
function scoped(role,claims={}) {
  return pgData(fn=>transaction(async c=>{
    if(role==="authenticated") await c.query("set local role authenticated");
    else if(role==="service_role") await c.query("set local role service_role");
    else await c.query("set local role anon");
    await c.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('request.jwt.claim.role',$3,true)",
      [JSON.stringify({...claims,role}),claims.sub??"",role]);
    return fn(c);
  }));
}
export const admin=scoped("service_role");
export const anonymous=scoped("anon");
export async function synthetic(email,password,coach=false,stepUp=false) {
  if(!/@(?:example\.com|(?:e2e|review)\.or\.test)$/.test(email)) throw Error("Synthetic email required");
  const id=randomUUID(), session=randomUUID(), hash=await passwordHash(password);
  const expires=Date.now()+3600000, aal=stepUp?"aal2":"aal1";
  await transaction(async c=>{
    await c.query("insert into auth.users(id,email,password_hash,email_confirmed_at) values($1,$2,$3,now())",[id,email,hash]);
    if(coach) await c.query("update public.profiles set role='coach' where id=$1",[id]);
    await c.query("insert into auth.sessions(id,user_id,aal,not_after,factor_at) values($1,$2,$3,$4,$5)",[session,id,aal,new Date(expires),stepUp?new Date():null]);
  });
  const claims={sub:id,session_id:session,aal,amr:stepUp?[{method:"totp",timestamp:Math.floor(Date.now()/1000)}]:[]};
  const payload=session+"."+expires;
  const token=payload+"."+createHmac("sha256",process.env.SESSION_SECRET).update(payload).digest("hex");
  return {id,user:{id},token,email,client:scoped("authenticated",claims)};
}
