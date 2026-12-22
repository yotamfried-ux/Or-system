// Read an isolated test receipt file after a clean stop or interruption.
// Emits counts only. An incomplete run can never be a successful soak.
import {createReadStream} from "node:fs";
import {createInterface} from "node:readline";
import {Client} from "pg";
import assert from "node:assert/strict";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

const db=new Client({connectionString:isolatedDatabase()});
let header,end,sequence=0,acknowledged=0,matches=0;
const batch=[],latest=new Map(),pending=new Map();
async function verify() {
  if(!batch.length) return;
  const result=await db.query(`
    select count(*)::int n from unnest($1::uuid[],$2::uuid[],$3::uuid[],$4::uuid[]) x(id,op,rel,uid)
    join chat_messages m on m.id=x.id and m.relationship_id=x.rel and m.sender_id=x.uid
      and m.client_message_id=x.op and m.body=$5`,[
    batch.map(r=>r.id),batch.map(r=>r.op),batch.map(r=>r.rel),batch.map(r=>r.uid),header.runId]);
  matches+=result.rows[0].n;
  batch.length=0;
}
await db.connect();
try {
  await db.query("begin isolation level repeatable read read only");
  const input=createInterface({input:createReadStream(process.argv[2]),crlfDelay:Infinity});
  for await(const line of input) {
    const row=JSON.parse(line);
    assert.equal(row.seq,sequence++);
    assert(!end);
    if(!header) {assert.equal(row.kind,"start");header=row;continue;}
    if(row.kind==="message") {
      batch.push(row);acknowledged++;
      if(batch.length>=2000) await verify();
    } else if(row.kind==="metric_pending") {
      assert.equal(header.format,2);
      assert(row.op && row.stamp);
      pending.set(row.rel+"/"+row.date,row);
    } else if(row.kind==="metric") {
      const key=row.rel+"/"+row.date;
      if(header.format===2) {
        const before=pending.get(key);
        assert(before && before.op===row.op && before.value===row.value && before.stamp===row.stamp,
          "metric receipt lacks its matching pre-commit record");
        pending.delete(key);
      }
      latest.set(key,row);
    }
    else {assert.equal(row.kind,"end");end=row;}
  }
  assert(header);
  await verify();
  const {rows:[messages]}=await db.query("select count(*)::int n,count(distinct client_message_id)::int distinct_ops from chat_messages where body=$1",[header.runId]);
  async function countMetrics(records) {
    const values=[...records.values()];
    const {rows:[metrics]}=await db.query(`select count(*)::int n from
      unnest($1::uuid[],$2::date[],$3::integer[],$4::timestamptz[]) x(rel,d,v,stamp)
      join progress_metrics p on p.relationship_id=x.rel and p.measured_on=x.d and p.steps=x.v
        and (x.stamp is null or x.stamp=p.updated_at)`,
      [values.map(x=>x.rel),values.map(x=>x.date),values.map(x=>x.value),values.map(x=>x.stamp??null)]);
    return metrics.n;
  }
  const confirmed=await countMetrics(latest);
  // Report an observed in-flight commit separately. Never convert an
  // unacknowledged value into a successful readback or completed soak.
  const inFlightMatches=await countMetrics(pending);
  // Explain an interrupted same-day overwrite only when both the key and
  // the exact newer timestamp/value pair match. Keep reconciliation strict.
  const overlapping=[...pending].filter(([key])=>latest.has(key));
  const {rows:[overwrites]}=await db.query(`select count(*)::int n from
    unnest($1::uuid[],$2::date[],$3::integer[],$4::timestamptz[],$5::timestamptz[]) x(rel,d,v,stamp,previous)
    join progress_metrics p on p.relationship_id=x.rel and p.measured_on=x.d
      and p.steps=x.v and p.updated_at=x.stamp and x.stamp>x.previous`,
    [overlapping.map(([,r])=>r.rel),overlapping.map(([,r])=>r.date),overlapping.map(([,r])=>r.value),
      overlapping.map(([,r])=>r.stamp),overlapping.map(([key])=>latest.get(key).stamp)]);
  const complete=!!end&&end.valid&&Object.keys(end.errors).length===0;
  const reconciled=matches===acknowledged&&messages.n===acknowledged&&messages.distinct_ops===acknowledged&&confirmed===latest.size&&pending.size===0;
  console.log(JSON.stringify({sha:header.sha,dirty:header.dirty,users:header.users,requestedSeconds:header.seconds,
    complete,reconciled,acknowledged,matches,persisted:messages.n,distinct:messages.distinct_ops,
    measurementDays:latest.size,measurementMatches:confirmed,unacknowledged:pending.size,inFlightMatches,
    latestSupersededInFlight:overwrites.n,unexplainedMeasurements:latest.size-confirmed-overwrites.n}));
  if(!complete||!reconciled) process.exitCode=1;
} finally {await db.end();}
