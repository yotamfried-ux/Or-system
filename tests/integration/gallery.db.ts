import {randomUUID} from "node:crypto";
import {Client} from "pg";
import {expect,test,vi} from "vitest";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";
import {galleryFilters,galleryPage,measurementPhotoCounts,type GalleryQuery} from "../../src/server/gallery";

vi.mock("server-only",()=>({}));
vi.mock("../../src/server/trainee",()=>({asUser:(fn:(connection:Client)=>unknown)=>fn(db)}));
const db=new Client({connectionString:isolatedDatabase()});

test("gallery windows include malformed legacy records, never expose hidden media, and respect live sessions",async()=>{
  const [coach,owner,outsider,rel]=Array.from({length:4},()=>randomUUID());
  const load=(query:GalleryQuery={})=>galleryPage(rel,galleryFilters(query));
  await db.connect();
  try {
    await db.query("begin");
    await db.query("set local lock_timeout='2s'");
    await db.query("set local statement_timeout='30s'");
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[coach,owner,outsider]]);
    await db.query("update profiles set role='coach' where id=$1",[coach]);
    await db.query("insert into coach_trainees(id,coach_id,trainee_id) values ($1,$2,$3)",[rel,coach,owner]);
    await db.query("insert into memberships(relationship_id,tier,starts_on,ends_on,initial_months) values($1,'premium',current_date-2,current_date+90,3)",[rel]);
    // Simulate pre-constraint imports exclusively inside this rollback.
    await db.query("alter table public.private_media drop constraint private_media_check");
    await db.query(`insert into private_media(id,relationship_id,owner_id,kind,state,photo_month,photo_angle,share_with_coach,uploaded_at)
      select gen_random_uuid(),$1,$2,'progress_photo','ready',
        date '2025-12-01'-i*interval '1 month',a,a<>'back',now()
      from generate_series(0,1000) i cross join unnest(array['front','side','back']) a`,[rel,owner]);
    await db.query(`insert into private_media(id,relationship_id,owner_id,kind,state,photo_month,photo_angle,share_with_coach)
      select gen_random_uuid(),$1,$2,'progress_photo','ready',
        case when i=1 then null when i=2 then date '2024-01-08' else date '2024-01-01' end,
        case when i=3 then null when i<3 then 'front' else 'unknown-'||i end,i<10
      from generate_series(1,14) i`,[rel,owner]);
    await db.query(`insert into private_media(id,relationship_id,owner_id,kind,state,share_with_coach,uploaded_at)
      select gen_random_uuid(),$1,$2,'technique_video','ready',i<3,now()-((i+1)/2)*interval '1 week' from generate_series(1,25) i`,[rel,owner]);
    async function login(uid:string) {
      const sid=randomUUID();
      await db.query("reset role");
      await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '30 minutes')",[sid,uid]);
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:uid,session_id:sid,role:"authenticated",aal:"aal1"})]);
      return sid;
    }
    await login(owner);
    const dates=[{measured_on:"2024-01-14"},{measured_on:"2024-01-23"},{measured_on:"2026-06-01"}];
    const counts=()=>measurementPhotoCounts(rel,dates);
    expect([...await counts()]).toEqual([["2024-01",3]]);
    const first=await load();
    expect(first.photos).toHaveLength(36);
    expect(first.more).toBe(true);
    expect(first.photos[0].month).toBe("2025-12-01");
    const next=await load({months:"1",against:"2025-12",legacy:"1",videos:"1"});
    expect(next.photos).toHaveLength(39);
    expect(next.photos.filter(m=>m.month==="2025-12-01").map(m=>m.angle)).toEqual(["back","front","side"]);
    const last=await load({months:"83",videos:"2"});
    expect(last.photos).toHaveLength(15);
    expect(last.more).toBe(false);
    expect(first.legacy).toHaveLength(13);
    expect(next.legacy).toHaveLength(2);
    expect(new Set([...first.legacy.slice(0,12),...next.legacy].map(m=>m.id)).size).toBe(14);
    expect(new Set([...first.videos.slice(0,12),...next.videos.slice(0,12),...last.videos].map(m=>m.id)).size).toBe(25);
    expect((await load({months:"1",against:"2024-12"})).photos).toHaveLength(36);
    expect((await load({months:"-5",against:"2026-13"})).photos).toEqual(first.photos);
    expect((await load({months:"84"})).photos).toEqual([]);
    await login(outsider);
    expect((await counts()).size).toBe(0);
    const none={photos:[],more:false,videos:[],legacy:[]};
    expect(await load({against:"2025-12"})).toEqual(none);
    const sid=await login(coach);
    expect([...await counts()]).toEqual([["2024-01",2]]);
    const shared=await load();
    expect(shared.photos).toHaveLength(24);
    expect(shared.legacy).toHaveLength(9);
    expect(shared.videos).toHaveLength(2);
    expect([...shared.photos,...shared.legacy,...shared.videos].every(m=>m.shared)).toBe(true);
    await db.query("reset role");
    await db.query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[sid]);
    await db.query("set local role authenticated");
    expect(await load()).toEqual(none);
    expect((await counts()).size).toBe(0);
  } finally {
    await db.query("rollback");
    await db.end();
  }
});
