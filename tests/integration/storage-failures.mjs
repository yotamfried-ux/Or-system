// Use only with the loopback --import storage-double in server and test.
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {writeFileSync,unlinkSync,existsSync,readFileSync} from "node:fs";
import {Client} from "pg";
import assert from "node:assert/strict";
import {synthetic,db} from "../../scripts/verify/fixture.mjs";
import "./storage-double.mjs";
const dir=process.env.TEST_STORE;
const app=new URL(process.env.OR_TEST_APP_URL);
assert.equal(app.hostname,"127.0.0.1");
test("offline, corrupted, truncated and lost upload responses leave no ready photo or object and free the slot",async t=>{
  const client=new Client({connectionString:db});
  await client.connect();
  t.after(()=>client.end());
  const coach=await synthetic(randomUUID()+"@example.com",randomUUID(),true);
  const trainee=await synthetic(randomUUID()+"@example.com",randomUUID());
  const {data:invite}=await coach.client.rpc("create_invitation_v1",{p_email:trainee.email});
  const {data:rel}=await trainee.client.rpc("accept_invitation_v1",{p_token:invite.token});
  assert.ok(rel);
  async function upload() {
    const form=new FormData();
    const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBOgAAAAASUVORK5CYII=","base64");
    form.set("file",new File([png],"test.png",{type:"image/png"}));
    form.set("angle","front");
    form.set("kind","progress_photo");
    return fetch(new URL("/api/v1/media",app),{method:"POST",headers:{origin:app.origin,cookie:"or_session="+trainee.token},body:form});
  }
  const records=async()=> (await client.query("select id,state from private_media where relationship_id=$1",[rel])).rows;
  let expected=0;
  for(const fault of ["offline","partial","corrupt","lost"]){
    writeFileSync(dir+"/fault",fault,{flag:"wx"});
    try {assert.equal((await upload()).status,503);} finally {unlinkSync(dir+"/fault");}
    const rows=await records();
    assert.equal(rows.length,++expected);
    for(const r of rows) {
      assert.equal(r.state,"failed");
      assert.equal(existsSync(dir+"/"+r.id),false);
      const {rows:[receipt]}=await client.query("select count(*) from storage.objects where name=$1",[r.id]);
      assert.equal(receipt.count,"0");
    }
  }
  assert.equal((await upload()).status,201);
  const ready=(await records()).filter(x=>x.state==="ready");
  assert.equal(ready.length,1);
  const original=ready[0].id;
  const object=JSON.parse(readFileSync(dir+"/"+original,"utf8"));
  const {rows:[saved]}=await client.query(`select metadata from storage.objects
    where bucket_id='or-progress-photos' and name=$1`,[original]);
  assert.deepEqual(saved.metadata,{size:Buffer.from(object.body,"base64").length,mimetype:"image/png",
    generation:"1",crc32c:object.crc32c});
  writeFileSync(dir+"/fault","corrupt",{flag:"wx"});
  try {assert.equal((await upload()).status,503);} finally {unlinkSync(dir+"/fault");}
  assert.deepEqual((await records()).filter(r=>r.state==="ready"),ready);
  assert.deepEqual(JSON.parse(readFileSync(dir+"/"+original,"utf8")),object);
  const replacement=await upload();
  assert.equal(replacement.status,201);
  const {id}=await replacement.json();
  const replaced=await records();
  assert.deepEqual(replaced.filter(r=>r.state==="ready"),[{id,state:"ready"}]);
  assert.equal(replaced.find(r=>r.id===original).state,"superseded");
  assert.ok(existsSync(dir+"/"+id));
  assert.ok(existsSync(dir+"/"+original));
  const {rows:[slots]}=await client.query(`select count(*)::int n from private_media a join private_media b
    using (relationship_id,owner_id,kind,photo_month,photo_angle)
    where a.id=$1 and b.id=$2 and a.photo_angle='front'
      and a.photo_month=date_trunc('month',a.uploaded_at at time zone 'Asia/Jerusalem')::date`,[original,id]);
  assert.equal(slots.n,1);
});
