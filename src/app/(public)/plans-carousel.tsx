"use client";
import { useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

/** Swipeable plans row (Or: "קרוסלה שאפשר להזיז ימינה ושמאלה"): native scroll-snap for touch, arrow buttons and keyboard for everyone else. */
export function PlansCarousel({ children, count }: { children: ReactNode; count: number }) {
  const track = useRef<HTMLDivElement>(null);
  // RTL: "next" moves toward the reading direction (left), i.e. a negative scrollLeft step.
  const step = (dir: 1 | -1) => { const t = track.current; if (!t) return; const card = t.querySelector<HTMLElement>(".pc-card"); t.scrollBy({ left: -dir * ((card?.offsetWidth ?? 320) + 16), behavior: "smooth" }); };
  return (
    <div className="pc">
      <div ref={track} className="pc-track" role="region" aria-roledescription="קרוסלה" aria-label={`מסלולים, ${count} כרטיסים. אפשר לגלול לצדדים`} tabIndex={0}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); step(1); } if (e.key === "ArrowRight") { e.preventDefault(); step(-1); } }}>
        {children}
      </div>
      <div className="pc-nav">
        <button type="button" className="pc-btn" onClick={() => step(-1)} aria-label="המסלול הקודם"><Icon name="arrow" size={20} /></button>
        <button type="button" className="pc-btn pc-btn--next" onClick={() => step(1)} aria-label="המסלול הבא"><Icon name="arrow" size={20} /></button>
      </div>
    </div>
  );
}
