// Synthetic, disposable clusters only. Never record access/session credentials.
// Keep the journal outside the worktree, restricted to the test operator.
import {openSync,writeFileSync,fdatasyncSync,closeSync,realpathSync} from "node:fs";
import {resolve,dirname,relative,isAbsolute} from "node:path";
import assert from "node:assert/strict";

export function receiptJournal(path,run) {
  if(!path) return;
  assert.equal(process.env.OR_EPHEMERAL,"1");
  assert(isAbsolute(path));
  const parent=realpathSync(dirname(resolve(path)));
  const root=realpathSync(process.cwd());
  assert(relative(root,parent).startsWith("../"),"journal must be outside worktree");
  const fd=openSync(path,"wx",0o600);
  let synced=0,seq=0;
  function append(kind,fields) {
    writeFileSync(fd,JSON.stringify({seq:seq++,kind,...fields})+"\n");
    if(kind==="start"||kind==="end"||kind==="metric_pending"||performance.now()-synced>=1000) {
      fdatasyncSync(fd);
      synced=performance.now();
    }
  }
  append("start",{...run,format:2});
  return {
    message:(op,rel,uid,id)=>append("message",{op,rel,uid,id}),
    // Persist the proposed tuple while its SQL transaction is still open.
    // The caller separately records success only after COMMIT returns.
    pending:(op,rel,date,value,stamp)=>append("metric_pending",{op,rel,date,value,stamp}),
    metric:(op,rel,date,value,stamp)=>append("metric",{op,rel,date,value,stamp}),
    finish:(valid,errors)=>{append("end",{valid,errors});closeSync(fd);}
  };
}
