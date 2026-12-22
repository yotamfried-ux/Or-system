// Component scaling only. Synthetic profiles, relationships and media metadata.
// No workout history, storage objects or production network calls.
import {statfsSync} from "node:fs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {Client} from "pg";
import {synthetic} from "../../scripts/verify/fixture.mjs";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
const setup=new URL(isolatedDatabase()), runtime=new URL(isolatedDatabase(process.env.CLOUD_SQL_DATABASE_URL));
assert.equal(runtime.port,setup.port);
assert.equal(runtime.username,"or_runtime");
const {withRequestContext,pool}=await import("../../src/lib/cloudsql-client.ts");
const db=new Client({connectionString:setup.href});
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const size=Number(process.env.ROSTER_COUNT||10000);
assert([10000,100000].includes(size));
const media=Number(process.env.ROSTER_MEDIA??100000);
assert([100000,1000000].includes(media) && media<=10*size);
const reserve=Number(process.env.ROSTER_RESERVE_MIB??1024);
assert(Number.isSafeInteger(reserve)&&reserve>=512);
await db.connect();
try {
  const start=performance.now();
  const count=async t=>Number((await db.query("select count(*) n from "+t)).rows[0].n);
  const existing=await count("auth.users");
  let coach;
  if(!existing) {
    coach=(await synthetic("wide-owner@example.com",randomUUID(),true,true)).id;
    await db.query("insert into or_private.owner_grants(profile_id) values($1)",[coach]);
    await db.query("create schema wide_roster; create table wide_roster.marker(id uuid primary key)");
    await db.query("insert into wide_roster.marker values($1)",[coach]);
  } else coach=(await db.query("select id from wide_roster.marker")).rows[0].id;
  let done=await count("coach_trainees");
  assert(done<=size);
  assert.equal(await count("private_media"),Math.min(done*10,media),"resume with the same media distribution");
  for(let i=done+1;i<=size;i+=1000) {
    if(process.env.PGDATA) {
      const fs=statfsSync(process.env.PGDATA);
      assert(fs.bavail*fs.bsize>=reserve*1048576,"database volume reserve reached between cohorts");
    }
    await db.query("begin");
    await db.query(`create temp table cohort on commit drop as
      select n,md5('wide-user'||n)::uuid uid,md5('wide-rel'||n)::uuid rel from generate_series($1::int,$2::int) n`,[i,i+999]);
    await db.query(`insert into auth.users(id,email,email_confirmed_at)
      select uid,'wide-'||n||'@example.invalid',now() from cohort;
      update public.profiles p set display_name='מתאמנת '||lpad(c.n::text,6,'0') from cohort c where p.id=c.uid;
      insert into coach_trainees(id,coach_id,trainee_id,active)
        select rel,id,uid,true from cohort cross join wide_roster.marker;
      insert into private_media(id,relationship_id,owner_id,kind,state,photo_month,photo_angle,share_with_coach,created_at,uploaded_at)
        select md5('wide-photo'||n||':'||j)::uuid,rel,uid,'progress_photo','ready',date_trunc('month',dt)::date,'front',true,dt,dt
        from cohort cross join generate_series(0,9) j cross join lateral (select current_date-make_interval(months=>j) dt) d
        where n<=${media/10};`);
    await db.query("commit");
  }
  await db.query("analyze public.coach_trainees; analyze public.profiles; analyze public.private_media");
  const actual={accounts:await count("auth.users"),relationships:await count("coach_trainees"),mediaMetadata:await count("private_media")};
  assert.deepEqual(actual,{accounts:size+1,relationships:size,mediaMetadata:media});
  const seedMs=performance.now()-start;
  const session=randomUUID();
  await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '1 hour')",[session,coach]);
  const ctx={uid:coach,role:"authenticated",claims:{sub:coach,role:"authenticated",session_id:session,aal:"aal1"}};
  const calls=[];
  const last="מתאמנת "+String(size).padStart(6,"0");
  for(const [operation,filter,offset] of [["first",{},0],["last",{},size-25],["search",{query:last},0]]) {
    const begin=performance.now();
    const page=await withRequestContext(ctx,async c=>{
      await c.query("set local statement_timeout='45s'");
      return (await c.query("select or_private.roster_page($1,'name',$2,25,true) v",[filter,offset])).rows[0].v;
    });
    assert.equal(page.total,operation==="search"?1:size);
    assert.equal(page.rows.length,Math.min(25,page.total));
    if(operation!=="first") assert.equal(page.rows.at(-1).name,last);
    calls.push({operation,ms:+(performance.now()-begin).toFixed(2),total:page.total,rows:page.rows.length,offset:page.offset});
  }
  for(const n of [1,size]) {
    const begin=performance.now();
    const photos=await withRequestContext(ctx,async c=>(await c.query(`
        select id=md5('wide-photo'||$1::text||':'||(row_number() over(order by photo_month desc)-1))::uuid as matches
        from private_media where relationship_id=md5('wide-rel'||$1::text)::uuid
          and state='ready' and kind='progress_photo' and share_with_coach
        order by photo_month desc limit 11`,[n])).rows);
    assert.equal(photos.length,n<=media/10?10:0);
    assert(photos.every(p=>p.matches));
    calls.push({operation:"media-"+n,ms:+(performance.now()-begin).toFixed(2),rows:photos.length});
  }
  const {rows:[{bytes}]}=await db.query("select pg_database_size(current_database()) bytes");
  console.log(JSON.stringify({sha:git("rev-parse","HEAD"),dirty:!!git("status","--porcelain"),actual,bytes,seedMs,calls},null,2));
} finally {await db.end();await pool.end();}
