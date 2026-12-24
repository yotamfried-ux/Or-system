"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cloneProgram } from "./actions";
import { Icon } from "@/components/ui/icons";

export function CloneButton({ sourceId, sourceVersion, name }: { sourceId: string; sourceVersion: number; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button className="btn btn--sm btn--quiet" disabled={pending} onClick={() => start(async () => { const r = await attempt(() => cloneProgram(sourceId, sourceVersion, `${name} · עותק`)); if (r.ok) router.push(`/coach/programs/${r.data.id}`); else setErr(r.message); })}><Icon name="swap" size={16} />{pending ? "משכפלת…" : "שכפול כתבנית"}</button>
      {err && <span className="error" role="alert" style={{ color: "var(--urgent)" }}>{err}</span>}
    </>
  );
}
