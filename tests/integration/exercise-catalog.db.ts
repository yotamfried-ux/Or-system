import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test, vi } from "vitest";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";
import { exerciseCatalog } from "../../src/server/exercise-catalog";

// Inject only the transaction. The actual catalog SQL runs under authenticated
// RLS, in a rolled-back disposable fixture with a real auth.sessions row.
vi.mock("server-only", () => ({}));
vi.mock("../../src/server/trainee", () => ({
  asUser: (work: (connection: Client) => unknown) => work(db),
}));
const db = new Client({ connectionString: isolatedDatabase() });

test("every active exercise occurs once, unreviewed and withdrawn links are not shown", async () => {
  const coach = randomUUID();
  const other = randomUUID();
  const sid = randomUUID();
  const large = process.env.OR_CATALOG_SCALE === "1";
  const n = large ? 10000 : 1001;
  await db.connect();
  try {
    await db.query("begin");
    await db.query("set local statement_timeout='60s'");
    await db.query("set local jit=off");
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[coach,other]]);
    await db.query("update profiles set role='coach' where id=any($1::uuid[])",[[coach,other]]);
    await db.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '30 minutes')",[sid,coach]);
    await db.query(`create temp table cohort on commit drop as
      select i,gen_random_uuid() as id from generate_series(1,$1::int) i`,[n+1]);
    await db.query(`insert into exercises(id,coach_id,name,name_en,muscles,category,instructions,key_points,
      common_mistakes,alternatives_na,archived_at)
      select id,$1,case when i=1 then 'Literal!%_' else 'Same name' end,'English','muscle',
        case when i=1 then 'משקל גוף' else 'BodyWeight' end,'do','cue','avoid',i=2,
        case when i>$2 then now() end from cohort`,[coach,n]);
    await db.query("insert into exercises(id,coach_id,name,category) values(gen_random_uuid(),$1,'Literal!%_','Other')",[other]);
    const expected = (await db.query("select id from exercises where coach_id=$1 and archived_at is null order by name,id",[coach])).rows.map(r=>r.id);
    async function authenticate() {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:coach,session_id:sid,role:"authenticated",aal:"aal1"})]);
    }
    await authenticate();
    const scope = await db.query(`select count(*)::int as total,
      count(*) filter(where e.coach_id<>$1)::int as foreign
      from or_private.exercise_link_coverage(false) f left join exercises e on e.id=f.exercise_id`,[coach]);
    expect(scope.rows[0]).toEqual({total:n,foreign:0});
    const pages = Math.ceil(n/30);
    const seen = [];
    // The regular fixture enumerates all pages. The explicit growth run
    // samples first, middle and last in addition to dense media coverage.
    const samples = large ? [1, Math.ceil(pages/2), pages] : Array.from({length:pages},(_,i)=>i+1);
    for (const page of samples) {
      const result = await exerciseCatalog("","",false,page,1);
      expect(result.total).toBe(n);
      expect(result.items.map(x=>x.id)).toEqual(expected.slice((page-1)*30,page*30));
      seen.push(...result.items.map(x=>x.id));
    }
    if (!large) expect(seen).toEqual(expected);
    await db.query("reset role");
    await db.query(`insert into exercise_alternatives(exercise_id,alternative_id)
      select a.id,b.id from cohort a join cohort b on b.i=a.i+1 where a.i<>2`);
    await db.query(`insert into exercise_videos(id,exercise_id,url,origin,reviewed_by,reviewed_at,withdrawn_at)
      select gen_random_uuid(),id,'https://example.invalid/'||i,'coach',
        case when i<>1 then $1::uuid end,case when i<>1 then now() end,case when i=2 then now() end from cohort`,[coach]);
    await authenticate();
    const start = performance.now();
    const last = await exerciseCatalog("","",false,99999,1);
    const elapsed = Math.round(performance.now()-start);
    if (large) process.stdout.write(JSON.stringify({active:n,elapsedMs:elapsed,sampledPages:samples.length})+"\n");
    expect(last.all).toBe(n);
    expect(last.page).toBe(pages);
    expect(last.areas.map(a=>a.count).sort((a,b)=>a-b)).toEqual([1,n-1]);
    // The first two have an unreviewed and a withdrawn video.
    const ids = (await db.query<{id:string}>("select id from exercises where coach_id=$1 and archived_at is null and name like 'Literal%'",[coach])).rows.map(r=>r.id);
    const literal = await exerciseCatalog("!%_","משקל גוף",false,1,1);
    expect(literal.items.map(x=>[x.id,x.name,x.video])).toEqual([[ids[0],"Literal!%_",null]]);
    const shown = [];
    for (const page of samples) shown.push(...(await exerciseCatalog("","",false,page,1)).items.map(x=>x.video));
    if (!large) expect(shown.filter(x=>!x)).toHaveLength(2);
    const archived = await exerciseCatalog("","",true,1,1);
    expect(archived.total).toBe(1);
    expect(archived.items[0].archived_at).toBeTruthy();
    await db.query("reset role");
    await db.query("update auth.sessions set revoked_at=now() where id=$1",[sid]);
    await authenticate();
    expect((await exerciseCatalog("","",false,1,1)).total).toBe(0);
    expect((await db.query("select * from or_private.exercise_link_coverage(false)")).rowCount).toBe(0);
  } finally {
    await db.query("rollback");
    await db.end();
  }
},180000);
