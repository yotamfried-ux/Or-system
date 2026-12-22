const ms=n=>Math.round(n*100)/100;

export async function measure(report,name,concurrency,count,work) {
  const timings=[], errors={};
  const t0=performance.now();
  let next=0;
  async function worker() {
    while(next<count) {
      const i=next++;
      const start=performance.now();
      let outcome;
      try { outcome=await work(i); }
      catch(err) {
        outcome=err?.name==="TimeoutError" ? "timeout" :
          /^[A-Z0-9]{5}$/.test(err?.sqlState) ? "sql_"+err.sqlState : "request_error";
      }
      if(outcome!==true) {
        const reason=typeof outcome==="number" ? "http_"+outcome :
          ["timeout","request_error"].includes(outcome) || /^sql_[A-Z0-9]{5}$/.test(outcome) ? outcome : "wrong_content";
        errors[reason]=(errors[reason]??0)+1;
      }
      timings.push(performance.now()-start);
    }
  }
  await Promise.all(Array.from({length:concurrency},worker));
  const elapsed=performance.now()-t0;
  const result={name,concurrency,count,elapsedMs:ms(elapsed),rps:ms(count*1000/elapsed),errors,
    ...percentiles(timings)};
  report.stages.push(result);
  return result;
}

export function percentiles(timings) {
  timings.sort((a,b)=>a-b);
  const p=q=>ms(timings[Math.ceil(q*timings.length)-1]);
  return {p50:p(.5),p95:p(.95),p99:p(.99)};
}
