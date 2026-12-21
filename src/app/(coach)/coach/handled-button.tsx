"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markHandled } from "./actions";

export function HandledButton({ ids }: { ids: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error,setError]=useState("");
  return <>
    <button className="btn btn--sm btn--ghost" disabled={pending} onClick={() => start(async () => {
      setError("");
      try {
        const result=await markHandled(ids);
        if (result.ok) router.refresh();
        else setError(result.message);
      } catch {
        setError("לא התקבל אישור מהשרת. אפשר לרענן ולנסות שוב.");
      }
    })}>{pending ? "מסמנת…" : ids.length>1 ? `טופל (${ids.length})` : "טופל"}</button>
    {error&&<p role="alert">{error}</p>}
  </>;
}
