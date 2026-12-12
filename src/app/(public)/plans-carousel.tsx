"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

export function PlansCarousel({ children, count }: { children: ReactNode; count: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [index,setIndex] = useState(0);
  function center(i: number, instant = false) {
    const el = track.current;
    const card = el?.children[i];
    if (!el || !card) return;
    const a = el.getBoundingClientRect(), b = card.getBoundingClientRect();
    el.scrollBy({left:(b.left+b.right-a.left-a.right)/2, behavior:instant || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
  }
  useEffect(() => {
    const el = track.current!;
    let current = count > 2 ? 1 : 0;
    function measure() {
      const box = el.getBoundingClientRect();
      let min = Infinity;
      Array.from(el.children).forEach((c,i) => {
        const r = c.getBoundingClientRect();
        const distance = Math.abs(r.left+r.right-box.left-box.right);
        if (distance < min) { min=distance; current=i; }
      });
      setIndex(current);
    }
    center(current,true);
    measure();
    const observer = new ResizeObserver(()=>center(current,true));
    observer.observe(el);
    el.addEventListener("scroll",measure);
    return () => { observer.disconnect(); el.removeEventListener("scroll",measure); };
  },[count]);
  return <div className="pc" onClick={event=>{
    const code = (event.target as Element).closest<HTMLElement>("[data-plan]")?.dataset.plan;
    const select = document.querySelector<HTMLSelectElement>("#lead-plan");
    if (code && select) select.value=code;
  }}>
    <div className="pc-track" ref={track} tabIndex={0} role="region" aria-roledescription="קרוסלה" aria-label="מסלולים"
      onFocus={e=>{const card=e.target.closest(".pc-card"); if(card) center(Array.from(e.currentTarget.children).indexOf(card));}}
      onKeyDown={e=>{
        const dest:Record<string,number> = {Home:0,End:count-1,ArrowLeft:index+1,ArrowRight:index-1};
        if (Object.hasOwn(dest,e.key)) { e.preventDefault(); center(dest[e.key]); }
      }}>{children}</div>
    {count>1 && <div className="pc-nav row">
      <button disabled={!index} className="iconbtn" type="button" aria-label="המסלול הקודם" onClick={()=>center(index-1)}><Icon name="arrow"/></button>
      <span aria-live="polite">{index+1} מתוך {count}</span>
      <button disabled={index===count-1} className="iconbtn" type="button" aria-label="המסלול הבא" onClick={()=>center(index+1)}><Icon name="arrow"/></button>
    </div>}
  </div>;
}
