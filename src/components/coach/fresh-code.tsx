"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { confirmCode } from "@/app/(coach)/coach/account/actions";

/** Asked before the fields of a sensitive action, so that nothing is filled in only to be refused. Holds for 15 minutes. */
export function FreshCode({ why }: { why: string }) {
  const router = useRouter(), id = useId();
  const [code, setCode] = useState(""), [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="stack-sm" noValidate onSubmit={(e) => {
      e.preventDefault();
      setError("");
      const field = e.currentTarget.querySelector("input");
      if (!/^\d{6}$/.test(code)) { setError("הקוד הוא 6 ספרות."); field?.focus(); return; }
      start(async () => {
        const r = await attempt(() => confirmCode(code));
        if (r.ok) router.refresh(); else { setError(r.message); field?.focus(); }
      });
    }}>
      <p>{why} האימות תקף ל־15 דקות.</p>
      <div className="field" style={{ maxWidth: 220 }}><label htmlFor={id}>קוד מאפליקציית האימות</label>
        <input id={id} className="input ltr" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.trim())}
          aria-invalid={error ? true : undefined} aria-describedby={error ? id + "e" : undefined} />
        {error && <p id={id + "e"} className="error" role="alert">{error}</p>}</div>
      <div className="row"><button className="btn btn--primary" disabled={pending}>{pending ? "בודקים…" : "אימות והמשך"}</button>
        <Link className="tap" href="/coach/account#factor">עדיין אין אפליקציית אימות? חיבור בחשבון שלי</Link></div>
    </form>
  );
}
