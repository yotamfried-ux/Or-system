"use client";
import { useEffect, useState } from "react";

type Timer = { planned: number; remaining: number; end: number | null; started: boolean };
const idle = (seconds: number): Timer => ({planned:seconds,remaining:seconds*1000,end:null,started:false});

function restore(key: string, planned: number) {
  try {
    const value: Timer = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (value && Number.isInteger(value.planned) && value.planned >= 0 && value.planned <= 3600 &&
        Number.isFinite(value.remaining) && value.remaining >= 0 && value.remaining <= value.planned*1000 &&
        typeof value.started === "boolean" && (value.end === null || Number.isSafeInteger(value.end))) {
      if (value.end === null) return value;
      const remaining = Math.max(0,Math.min(value.remaining,value.end-Date.now()));
      return {...value,remaining,end:remaining ? Date.now()+remaining : null};
    }
  } catch { /* Storage is optional for the timer. */ }
  return idle(planned);
}

export function useRestTimer(sessionId:string, initialPlanned:number, finished:boolean) {
  const key = "or.rest." + sessionId;
  const [timer,setTimer] = useState<Timer | null>(null);
  const [now,setNow] = useState(0);
  useEffect(() => {
    if (finished) {
      try { sessionStorage.removeItem(key); } catch { /* No storage available. */ }
      return;
    }
    setNow(Date.now());
    setTimer(restore(key,initialPlanned));
  },[key,initialPlanned,finished]);

  useEffect(() => {
    if (!timer || finished) return;
    try { sessionStorage.setItem(key,JSON.stringify(timer)); } catch { /* Continue in memory. */ }
    const end = timer.end;
    if (end === null) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= end) {
        setTimer({...timer,end:null,remaining:0});
        navigator.vibrate?.(200);
      }
    };
    const id = window.setInterval(tick,200);
    document.addEventListener("visibilitychange",tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange",tick); };
  },[key,timer,finished]);

  const {planned,remaining,end,started} = timer ?? idle(initialPlanned);
  const running = end !== null;
  const left = Math.ceil((running ? Math.max(0,Math.min(remaining,end-now)) : remaining)/1000);
  return {
    planned,left,running,wasRunning:started,
    toggle() {
      const time = Date.now();
      const ms = running ? Math.max(0,Math.min(remaining,end-time)) : remaining || planned*1000;
      setNow(time);
      setTimer({planned,remaining:ms,end:running ? null : time+ms,started:true});
    },
    reset() { setTimer(idle(planned)); },
    arm(seconds:number) { if (!running) setTimer(idle(seconds)); },
  };
}
