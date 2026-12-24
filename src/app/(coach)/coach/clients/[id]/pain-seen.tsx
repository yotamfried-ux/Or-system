"use client";
import { attempt } from "@/lib/attempt";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markPainSeen } from "./actions";

export function PainSeenButton({ relationshipId, notificationId }: { relationshipId: string; notificationId: string }) {
  const router = useRouter(); const [pending, start] = useTransition(); const [err, setErr] = useState<string | null>(null);
  return (
    <span className="row" style={{ gap: 8 }}>
      <button className="btn btn--sm btn--quiet" disabled={pending} onClick={() => start(async () => { const r = await attempt(() => markPainSeen(relationshipId, notificationId)); if (r.ok) router.refresh(); else setErr(r.message); })}>{pending ? "מסמנת…" : "סימון כנקרא"}</button>
      {err && <span role="alert" className="meta" style={{ color: "var(--urgent)" }}>{err}</span>}
    </span>
  );
}
