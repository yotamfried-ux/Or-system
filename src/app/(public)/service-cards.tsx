"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import * as L from "@/content/landing-2026-12-12";
import { WaIcon, WaLink } from "./wa";

type Svc = { title: string; body?: string } | undefined;

function Pic({ img }: { img: L.Img }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={L.src(img)} srcSet={L.srcSet(img)} sizes="(min-width:1024px) 30vw, (min-width:640px) 45vw, 92vw" width={img.w} height={img.h} alt={img.alt} loading="lazy" decoding="async" />;
}

/**
 * A service card that turns over to show "מה תקבלו במסלול?" (Or, Dec 12). Both faces share one grid cell, so the card
 * keeps the taller face's height (no layout shift, no clipping). The hidden face is inert. A real button with
 * aria-expanded drives it (keyboard, touch, mouse); clicking the card surface does the same. Reduced motion: the faces
 * swap without rotating.
 */
function FlipCard({ id, tag, kicker, title, body, media, back, backTitle, topic }: {
  id: string; tag: string; kicker: string; title: string; body: string; media: ReactNode; back: [string, string][]; backTitle: string; topic: "private" | "shared";
}) {
  const [flipped, setFlipped] = useState(false);
  const frontBtn = useRef<HTMLButtonElement>(null), backBtn = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const turn = (to: boolean) => { moved.current = true; setFlipped(to); };
  // Focus follows the turn. The incoming face becomes visible at the edge-on midpoint of the turn (.35s), and the browser
  // will not focus a visibility:hidden element, so retry each frame until focus lands (or ~1s passes).
  useEffect(() => {
    if (!moved.current) return;
    const target = () => (flipped ? backBtn : frontBtn).current;
    let raf = 0; const t0 = performance.now();
    const attempt = () => {
      const el = target(); el?.focus({ preventScroll: true });
      if (el && document.activeElement !== el && performance.now() - t0 < 1000) raf = requestAnimationFrame(attempt);
    };
    raf = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(raf);
  }, [flipped]);
  const surface = (to: boolean) => (e: React.MouseEvent) => { if (!(e.target as Element).closest("a,button")) turn(to); };
  return (
    <article className={`svc-card svc-flip${flipped ? " is-flipped" : ""}`} aria-labelledby={`${id}-t`} data-card={topic}>
      <div className="svc-flip__inner">
        <div className="svc-face svc-face--front" inert={flipped} aria-hidden={flipped || undefined} onClick={surface(true)}>
          <div className="svc-media"><span className="svc-clip">{media}</span><span className="svc-badge" aria-hidden="true"><Icon name={topic === "private" ? "user" : "users"} size={18} /></span></div>
          <div className="svc-body">
            <p className="svc-tag"><span>{tag}</span> {kicker}</p>
            <h3 id={`${id}-t`}>{title}</h3>
            <p>{body}</p>
            <div className="svc-actions">
              <button ref={frontBtn} type="button" className="btn btn--quiet svc-more" aria-expanded={flipped} aria-controls={`${id}-back`} onClick={() => turn(true)}>
                {backTitle}<Icon name="swap" size={16} />
              </button>
              <WaLink topic={topic} className="svc-wa"><WaIcon size={16} />{L.services.whatsappHint}</WaLink>
            </div>
          </div>
        </div>
        <div className="svc-face svc-face--back" id={`${id}-back`} inert={!flipped} aria-hidden={!flipped || undefined} onClick={surface(false)}>
          <p className="svc-tag"><span>{tag}</span> {title}</p>
          <h4>{backTitle}</h4>
          <ul>{back.map(([b, t]) => <li key={b}><Icon name="check" size={16} /><span><strong>{b}:</strong> {t}</span></li>)}</ul>
          <div className="svc-actions">
            <WaLink topic={topic} className="btn btn--accent"><WaIcon />{L.services.whatsappHint}</WaLink>
            <button ref={backBtn} type="button" className="btn btn--quiet svc-back" aria-expanded={flipped} aria-controls={`${id}-back`} onClick={() => turn(false)}>
              <Icon name="back" size={16} />חזרה לכרטיס
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function ServiceCards({ online, personal, group }: { online: Svc; personal: Svc; group: Svc }) {
  const S = L.services;
  return (
    <div className="svc-grid">
      {online && <article className="svc-card svc-card--link" aria-labelledby="svc-online-t" data-card="online">
        <div className="svc-media"><span className="svc-clip"><Pic img={S.online.image} /></span><span className="svc-badge" aria-hidden="true"><Icon name="chat" size={18} /></span></div>
        <div className="svc-body">
          <p className="svc-tag"><span>{S.online.tag}</span></p>
          <h3 id="svc-online-t"><Link href="/online" className="svc-stretch">{online.title}</Link></h3>
          <p>{online.body || S.online.body}</p>
          <div className="svc-actions">
            <span className="btn btn--quiet svc-more" aria-hidden="true">BASIC ו-PREMIUM<Icon name="arrow" size={16} /></span>
            <WaLink topic="online" className="svc-wa"><WaIcon size={16} />{S.whatsappHint}</WaLink>
          </div>
        </div>
      </article>}
      {personal && <FlipCard id="svc-private" tag={S.private.tag} kicker={S.private.kicker} title={personal.title} body={personal.body || S.private.body}
        media={<Pic img={S.private.image} />} back={S.private.back} backTitle={S.private.backTitle} topic="private" />}
      {group && <FlipCard id="svc-shared" tag={S.shared.tag} kicker={S.shared.kicker} title={group.title} body={group.body || S.shared.body}
        media={<div className="svc-tile" aria-hidden="true"><Icon name="users" size={44} /><span>קבוצה קטנה</span></div>}
        back={S.shared.back} backTitle={S.shared.backTitle} topic="shared" />}
    </div>
  );
}
