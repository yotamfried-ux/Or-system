// Exercise a full, quiescent synthetic cohort via HTTP. No database dump,
// bearer token, row values or workbook contents are retained by this runner.
import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as wait} from "node:timers/promises";
import {Client} from "pg";
import {isolatedDatabase} from "../../scripts/verify/guard.mjs";

const client = new Client({connectionString:isolatedDatabase()});
const origin=process.env.OR_TEST_APP_URL;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const session=randomUUID(),expires=Date.now()+3600000;
const sig=createHmac("sha256",process.env.SESSION_SECRET).update(session+"."+expires).digest("hex");
const post=(path,data)=>fetch(origin+path,{method:"POST",redirect:"error",headers:{
  origin,cookie:"or_session="+session+"."+expires+"."+sig,"content-type":"application/json"
},body:JSON.stringify(data)});
const dir=mkdtempSync(join(tmpdir(),"momentus-synthetic-"));
const file=join(dir,"readback.xlsx");
const totals={jobs:0,rateWaits:0,customers:0,payments:0,refunds:0,bytes:0,gross:0,refunded:0};
const cents=v=>Math.round(v*100);
await client.connect();
try {
  const {rows:[run]}=await client.query("select *,anchor::text last from scale_test.run where completed=trainees");
  assert.ok(run);
  await client.query("insert into auth.sessions(id,user_id,aal,not_after) values($1,$2,'aal1',$3)",[session,run.coach,new Date(expires)]);
  const clients=(await client.query(`select display_name from profiles p join coach_trainees c on c.trainee_id=p.id
    order by display_name collate "C",c.id`)).rows.map(x=>x.display_name);
  const {rows:receipts}=await client.query("select id,amount_minor from payment_records order by received_on,id");
  const {rows:refunds}=await client.query("select payment_id,amount_minor from payment_refunds order by refunded_on,id");
  const gross=receipts.reduce((n,x)=>n+Number(x.amount_minor),0);
  const refunded=refunds.reduce((n,x)=>n+Number(x.amount_minor),0);
  const summary=[gross,refunded,gross-refunded];
  for(const kind of ["customers","financial"]) {
    const customer=kind==="customers";
    const parts=Math.ceil((customer?clients.length:Math.max(receipts.length,refunds.length))/500);
    for(let part=1;part<=parts;part++){
      const columns=customer?["name","status"]:["summary","payments","refunds","outstanding"];
      const filters=customer?{part,sort:"name",quick:"all"}:{part,from:run.last.slice(0,4)+"-01-01",to:run.last};
      const body={kind,filters,columns,id:randomUUID()};
      const preview=await post("/api/v1/exports",{...body,preview:true});
      assert.equal(preview.status,200);
      const scope=await preview.json();
      assert.equal(scope.parts,parts);
      const issue=()=>post("/api/v1/exports",{...body,preview:scope.preview});
      let result=await issue();
      if(result.status===429) {
        // Respect the application minute bucket.
        totals.rateWaits++;
        await wait(60500-Date.now()%60000);
        result=await issue();
      }
      assert.equal(result.status,201);
      const job=await result.json();
      const response=await post("/api/v1/exports/"+body.id+"/download",{token:job.downloadToken});
      assert.equal(response.status,200);
      const bytes=Buffer.from(await response.arrayBuffer());
      totals.bytes+=bytes.length;
      writeFileSync(file,bytes,{mode:0o600});
      const book=JSON.parse(execFileSync(process.env.OR_TEST_PYTHON??"python3",["-I","tests/tools/read_xlsx.py",file],{encoding:"utf8",maxBuffer:4194304}));
      const sheets=Object.values(book);
      assert(sheets.every(s=>s.rtl&&s.rows.every(row=>row.every(c=>c.t!=="f"))));
      assert.equal(job.rowCount,scope.rowCount);
      assert.equal(job.rowCount,(customer?sheets.slice(0,1):sheets).reduce((n,s)=>n+s.rows.length-1,0));
      if(customer){
        assert.deepEqual(Object.keys(book),["לקוחות","פרטי הייצוא"]);
        const rows=book["לקוחות"].rows.slice(1);
        assert.deepEqual(rows.map(r=>r[0].v),clients.slice((part-1)*500,part*500));
        totals.customers+=rows.length;
      }else{
        assert.deepEqual(Object.keys(book),["סיכום","תשלומים","החזרים","יתרות פתוחות"]);
        assert.deepEqual(book["סיכום"].rows.slice(1,4).map(r=>cents(r[2].v)),summary);
        for(const row of book["תשלומים"].rows.slice(1)){
          const exp=receipts[totals.payments++];
          assert.equal(row[5].v,exp.id);
          assert.equal(cents(row[1].v),Number(exp.amount_minor));
          totals.gross+=cents(row[1].v);
        }
        for(const row of book["החזרים"].rows.slice(1)){
          const exp=refunds[totals.refunds++];
          assert.equal(row[3].v,exp.payment_id);
          assert.equal(cents(row[1].v),Number(exp.amount_minor));
          totals.refunded+=cents(row[1].v);
        }
      }
      totals.jobs++;
      console.error(kind,part,parts,job.rowCount);
    }
  }
  assert.deepEqual([totals.customers,totals.payments,totals.refunds,totals.gross,totals.refunded],
    [run.trainees,receipts.length,refunds.length,gross,refunded]);
  assert.equal((await client.query("select count(*) from or_private.export_jobs where file is not null")).rows[0].count,"0");
  console.log(JSON.stringify({...totals,net:gross-refunded,tier:run.tier,unclaimedFiles:0}));
} finally {
  await client.query("update auth.sessions set not_after=now() where id=$1",[session]);
  await client.end();
  rmSync(dir,{recursive:true,force:true});
}
