"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { markHandled } from "./actions";

export function HandledButton({ ids }: { ids: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="btn btn--sm btn--ghost" disabled={pending} onClick={() => start(async () => { const r = await markHandled(ids); if (r.ok) router.refresh(); })}>{pending ? "מסמנת…" : "טופל"}</button>;
}
