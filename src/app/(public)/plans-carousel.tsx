"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

/** Plans row (Or: "קרוסלה שאפשר להזיז ימינה ושמאלה"). When all cards fit they sit centred and nothing else is shown.
 *  When they don't, the row scrolls with native swipe/scroll-snap (the next card peeks in), the keyboard arrows move it,
 *  and arrow buttons appear only for mouse users, since touch users already swipe. */
export function PlansCarousel({ children, count }: { children: ReactNode; count: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const t = track.current; if (!t) return;
    const check = () => setOverflow(t.scrollWidth > t.clientWidth + 2);
    check();
    const ro = new ResizeObserver(check); ro.observe(t);
    return () => ro.disconnect();
  }, []);
  // RTL: "next" moves toward the reading direction (left), i.e. a negative scrollLeft step.
  const step = (dir: 1 | -1) => { const t = track.current; if (!t) return; const card = t.querySelector<HTMLElement>(".pc-card"); t.scrollBy({ left: -dir * ((card?.offsetWidth ?? 320) + 16), behavior: "smooth" }); };
  return (
    <div className="pc">
      <div ref={track} className="pc-track" role="region" aria-roledescription="קרוסלה" aria-label={overflow ? `מסלולים, ${count} כרטיסים. אפשר לגלול לצדדים` : `מסלולים, ${count} כרטיסים`} tabIndex={overflow ? 0 : undefined}
        onKeyDown={(e) => { if (!overflow) return; if (e.key === "ArrowLeft") { e.preventDefault(); step(1); } if (e.key === "ArrowRight") { e.preventDefault(); step(-1); } }}>
        {children}
      </div>
      {overflow && (
        <div className="pc-nav">
          <button type="button" className="pc-btn" onClick={() => step(-1)} aria-label="המסלול הקודם"><Icon name="arrow" size={20} /></button>
          <button type="button" className="pc-btn pc-btn--next" onClick={() => step(1)} aria-label="המסלול הבא"><Icon name="arrow" size={20} /></button>
        </div>
      )}
    </div>
  );
}
