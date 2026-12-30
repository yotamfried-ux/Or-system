"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { askNow, useMark } from "@/components/chat/live";

/** Screens that hold work of their own: a workout that is running, a questionnaire, a program that is being built. A conversation has its own way (useLiveMessages). */
const OWN = /^\/app\/(workout|checkin)\/|^\/coach\/programs\/for\/|\/messages(\/|$)/;

/** Shows what the other side saved on the screen that is already open. Whatever is being typed is never touched: then a small line offers it instead. */
export function LiveScreen({ mark }: { mark: string }) {
  const router = useRouter(), path = usePathname(), place = `${path}?${useSearchParams()}`;
  const now = useMark(), shown = useRef(mark);
  const fields = useRef(new Set<HTMLInputElement>()), back = useRef(false);
  const [offer, setOffer] = useState(false);
  const [pending, start] = useTransition();
  /** A field that was changed and is still on the screen with something in it. */
  const typing = () => [...fields.current].some((f) => f.isConnected && f.value !== "");
  const show = (next: string) => { shown.current = next; setOffer(false); start(() => router.refresh()); };

  useEffect(() => {
    const type = (e: Event) => { if ((e.target as HTMLElement).closest?.("main,[role=dialog]")) fields.current.add(e.target as HTMLInputElement); };
    // Back and forward bring the page as it was left, so it is asked for again once there is an answer from the server.
    const again = () => { void askNow().then((ok) => { if (ok && !typing()) router.refresh(); }); };
    const went = () => { back.current = true; }, kept = (e: PageTransitionEvent) => { if (e.persisted) again(); };
    document.addEventListener("input", type); window.addEventListener("popstate", went); window.addEventListener("pageshow", kept);
    return () => { document.removeEventListener("input", type); window.removeEventListener("popstate", went); window.removeEventListener("pageshow", kept); };
  }, [router]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    fields.current.clear();
    if (!back.current) return;
    back.current = false;
    void askNow().then((ok) => { if (ok && !typing() && !OWN.test(location.pathname)) router.refresh(); });
  }, [place, router]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (now === undefined || now === shown.current) return;
    const look = () => {
      // An open window is left alone, and looked at again until it closes.
      if (OWN.test(path) || document.querySelector("[role=dialog],[role=alertdialog]")) return false;
      if (typing()) { setOffer(true); return true; }
      show(now);
      return true;
    };
    if (look()) return;
    const timer = setInterval(() => { if (look()) clearInterval(timer); }, 1000);
    return () => clearInterval(timer);
  }, [now, place]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="news-region" role="status">{offer && <div className="news-bar"><span>יש כאן מידע חדש</span>
    <button type="button" className="btn btn--sm btn--accent" disabled={pending} onClick={() => show(now!)}>להציג</button></div>}</div>;
}
