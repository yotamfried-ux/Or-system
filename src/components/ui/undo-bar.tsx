"use client";
import { createContext, useContext, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { attempt } from "@/lib/attempt";
import type { ActionResult } from "@/lib/rpc";
import { Icon } from "./icons";

type Offer = { text: string; undo: () => Promise<ActionResult<null>> };
const Undo = createContext<(offer: Offer) => void>(() => {});
export const useUndo = () => useContext(Undo);

/** Says what was just done and takes it back in one press. It stays for ten seconds, and longer while it is being used. */
export function UndoProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [error, setError] = useState("");
  const [held, hold] = useState(false);
  const [pending, start] = useTransition();
  const show = useMemo(() => (next: Offer) => { setError(""); setOffer(next); }, []);
  useEffect(() => {
    if (!offer || held || pending || error) return;
    const timer = setTimeout(() => setOffer(null), 10_000);
    return () => clearTimeout(timer);
  }, [offer, held, pending, error]);
  return (
    <Undo.Provider value={show}>
      {children}
      <div className="undo-region" role="status">
        {offer && <div className="undo-bar" onFocus={() => hold(true)} onBlur={() => hold(false)} onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)}>
          <span>{error || offer.text}</span>
          <button type="button" className="btn btn--sm btn--accent" disabled={pending} onClick={() => start(async () => {
            const r = await attempt(offer.undo);
            if (r.ok) { setOffer(null); hold(false); router.refresh(); } else setError(r.message);
          })}>{pending ? "מחזירה…" : error ? "ניסיון נוסף" : "ביטול"}</button>
          <button type="button" className="undo-bar__x" aria-label="סגירת ההודעה" onClick={() => { setOffer(null); hold(false); }}><Icon name="x" size={18} /></button>
        </div>}
      </div>
    </Undo.Provider>
  );
}
