import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

const connectionString=isolatedDatabase();
const client=()=>new Client({connectionString,connectionTimeoutMillis:5000});

test("export purge bounds both queues, skips active locks and recovers a lost worker",async()=>{
  const setup=client(),worker=client(),peer=client();
  const owner=randomUUID();
  let created=false;
  async function purge(c) {
    await c.query("begin");
    await c.query("set local lock_timeout='500ms'");
    await c.query("set local statement_timeout='5s'");
    await c.query("set local role service_role");
    return (await c.query("select public.purge_exports_v1() as n")).rows[0].n;
  }
  const counts=async()=>Object.fromEntries((await setup.query(
    "select state,count(*)::int n from or_private.export_jobs where owner_id=$1 group by state",[owner],
  )).rows.map(r=>[r.state,r.n]));
  try {
    await Promise.all([setup.connect(),worker.connect(),peer.connect()]);
    assert.equal((await setup.query("select count(*)::int n from or_private.export_jobs")).rows[0].n,0,"requires fresh PG fixture");
    await setup.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[owner,owner+"@example.invalid"]);
    created=true;
    await setup.query(`insert into or_private.export_jobs
      (id,owner_id,kind,filters,columns,state,file,token_digest,expires_at,created_at)
      select gen_random_uuid(),$1,'customers','{"query":"synthetic","status":"active"}',array['name'],
        case when n<=157 or n=301 then 'ready' else 'generating' end,
        case when n<=157 or n=301 then decode('01','hex') end,
        extensions.digest(n::text,'sha256'),
        case when n=301 then now()+interval '10 minutes' else now()-n*interval '1 minute' end,
        case when n=302 then now() else now()-(n+10)*interval '1 minute' end
      from generate_series(1,302) n`,[owner]);
    await setup.query("begin");
    await setup.query("select id from or_private.export_jobs where owner_id=$1 and state='ready' order by expires_at limit 1 for update",[owner]);
    assert.equal(await purge(worker),100);
    assert.equal(await purge(peer),100);
    await peer.query("commit");
    assert.deepEqual(await counts(),{ready:108,generating:94,expired:50,failed:50});
    // Closing the connection rolls back the unacknowledged first batch.
    await worker.end();
    assert.equal(await purge(peer),100);
    await peer.query("commit");
    assert.equal(await purge(peer),93);
    await peer.query("commit");
    assert.equal(await purge(peer),6);
    await peer.query("commit");
    assert.equal(await purge(peer),0);
    await peer.query("commit");
    await setup.query("commit");
    assert.equal(await purge(peer),1);
    await peer.query("commit");
    assert.equal(await purge(peer),0);
    await peer.query("commit");
    assert.deepEqual(await counts(),{ready:1,generating:1,expired:157,failed:143});
    const {rows:[row]}=await setup.query(`select
       count(*) filter(where state in ('expired','failed') and file is null and token_digest is null and
         filters='{"status":"active"}' and finished_at is not null)::int cleaned,
       count(*) filter(where state='failed' and failure_code='generation_timeout')::int timed_out,
       count(*) filter(where state='ready' and file is not null and token_digest is not null and filters ? 'query')::int usable
       from or_private.export_jobs where owner_id=$1`,[owner]);
    assert.deepEqual(row,{cleaned:300,timed_out:143,usable:1});
  } finally {
    await Promise.allSettled([setup.end(),worker.end(),peer.end()]);
    if(created) {
      const cleanup=client();
      await cleanup.connect();
      try {
        await cleanup.query("begin");
        await cleanup.query("delete from or_private.export_jobs where owner_id=$1",[owner]);
        await cleanup.query("delete from auth.users where id=$1 and email=$2",[owner,owner+"@example.invalid"]);
        await cleanup.query("commit");
      } finally {await cleanup.end();}
    }
  }
});
