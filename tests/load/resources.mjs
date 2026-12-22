// Shared Linux cgroup counters include all colocated workloads and page cache.
// PG observations cover just the target DB. A point sample can miss short waits.
import {readFileSync} from "node:fs";
import {setTimeout as wait} from "node:timers/promises";
const read=file=>{try{return readFileSync("/sys/fs/cgroup/"+file,"utf8");}catch{return "";}};
const counter=(file,key)=>Number(read(file).split("\n").find(l=>l.startsWith(key+" "))?.split(" ")[1]);
const cpu=()=>counter("cpu.stat","usage_usec");
const oom=()=>counter("memory.events","oom_kill");
export async function observe(client) {
  const size=async()=>Number((await client.query("select pg_database_size(current_database()) bytes")).rows[0].bytes);
  const beginBytes=await size(), startCpu=cpu(), startOom=oom(), start=performance.now();
  let running=true;
  const peaks={connections:0,active:0,locks:0,memoryBytes:0};
  let samples=0;
  async function monitor() {
    while(running) {
      const {rows:[r]}=await client.query(`
        select count(*) connections,count(*) filter(where state='active') active,
          count(*) filter(where wait_event_type='Lock') locks from pg_stat_activity
        where datname=current_database() and backend_type='client backend' and pid<>pg_backend_pid()`);
      for(const k of ["connections","active","locks"]) peaks[k]=Math.max(peaks[k],Number(r[k]));
      peaks.memoryBytes=Math.max(peaks.memoryBytes,Number(read("memory.current")));
      samples++;
      await wait(500);
    }
  }
  const monitoring=monitor().catch(e=>e);
  return async()=>{
    running=false;
    const elapsed=performance.now()-start;
    const cores=(cpu()-startCpu)/1000/elapsed;
    const oomKills=oom()-startOom;
    const error=await monitoring;
    if(error) throw error;
    return {beginBytes,endBytes:await size(),samples,peaks,sharedCgroupMeanCores:+cores.toFixed(3),oomKills};
  };
}
