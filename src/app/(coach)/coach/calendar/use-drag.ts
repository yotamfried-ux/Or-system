"use client";
import { useEffect, useRef, useState } from "react";
import { snap } from "@/lib/calendar";
import type { Entry } from "./data";

export type Drag = { entry: Entry; day: string; start: number; x: number; y: number };
type Press = { entry: Entry; x: number; y: number; grab: number; touch: boolean; live: boolean; timer: number };

export const movable = (e: Entry) => e.state === "planned";

/** Moving an item by hand. A mouse drags at once. A finger has to rest on the item first, so that scrolling never moves
 *  a workout. A place that takes a drop has data-drop with its day; data-from and data-to give the hours it shows. */
export function useDrag(onDrop: (entry: Entry, day: string, start: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null), now = useRef<Drag | null>(null), dropped = useRef(false), drop = useRef(onDrop);
  useEffect(() => { drop.current = onDrop; });

  useEffect(() => {
    const root = board.current;
    let frame = 0;
    const show = (next: Drag | null) => { now.current = next; setDrag(next); };
    const aim = (p: Press, x: number, y: number) => {
      const at = now.current ?? { entry: p.entry, day: p.entry.day, start: p.entry.start, x, y };
      let day = at.day, start = at.start;
      for (const place of root?.querySelectorAll<HTMLElement>("[data-drop]") ?? []) {
        const box = place.getBoundingClientRect();
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
        day = place.dataset.drop!;
        const from = Number(place.dataset.from), to = Number(place.dataset.to);
        start = place.dataset.from && p.entry.kind === "coach" ? snap(from + (y - p.grab - box.top) / box.height * (to - from), from, to) : p.entry.start;
        break;
      }
      show({ entry: p.entry, day, start, x, y });
    };
    const lift = (p: Press) => {
      p.live = true;
      if (p.touch) navigator.vibrate?.(12);
      aim(p, p.x, p.y);
      const edge = () => {
        if (!p.live) return;
        const at = now.current;
        const by = !at ? 0 : at.y < 90 ? -10 : at.y > innerHeight - 110 ? 10 : 0;
        if (at && by) { scrollBy(0, by); aim(p, at.x, at.y); }
        frame = requestAnimationFrame(edge);
      };
      frame = requestAnimationFrame(edge);
    };
    const end = (keep: boolean) => {
      const p = press.current, at = now.current;
      if (!p) return;
      clearTimeout(p.timer); cancelAnimationFrame(frame);
      press.current = null;
      if (!p.live) return;
      p.live = false; show(null);
      // The click that follows the release must not open the panel.
      dropped.current = true; setTimeout(() => { dropped.current = false; }, 50);
      if (keep && at && (at.day !== p.entry.day || at.start !== p.entry.start)) drop.current(p.entry, at.day, at.start);
    };
    const down = (e: PointerEvent) => {
      const item = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-entry]") : null;
      const entry = item && entries.current.get(item.dataset.entry!);
      if (!item || !entry || e.button !== 0 || !e.isPrimary || !movable(entry)) return;
      const p: Press = { entry, x: e.clientX, y: e.clientY, grab: e.clientY - item.getBoundingClientRect().top, touch: e.pointerType !== "mouse", live: false, timer: 0 };
      press.current = p;
      if (p.touch) p.timer = window.setTimeout(() => lift(p), 350);
    };
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p || !e.isPrimary) return;
      const far = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (p.live) return aim(p, e.clientX, e.clientY);
      if (p.touch) { if (far > 10) end(false); return; }
      if (far > 5) lift(p);
    };
    const up = () => end(true), stop = () => end(false);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && press.current?.live) { e.stopPropagation(); end(false); } };
    // Has to be there before the finger comes down, or the browser starts to scroll.
    const hold = (e: TouchEvent) => { if (press.current?.live && e.cancelable) e.preventDefault(); };
    const menu = (e: Event) => { if (press.current?.touch) e.preventDefault(); };
    const native = (e: Event) => e.preventDefault();
    root?.addEventListener("pointerdown", down);
    root?.addEventListener("touchmove", hold, { passive: false });
    root?.addEventListener("contextmenu", menu);
    root?.addEventListener("dragstart", native);
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", stop); addEventListener("keydown", key, true);
    return () => {
      end(false);
      root?.removeEventListener("pointerdown", down); root?.removeEventListener("touchmove", hold); root?.removeEventListener("contextmenu", menu); root?.removeEventListener("dragstart", native);
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", stop); removeEventListener("keydown", key, true);
    };
  }, []);

  const entries = useRef(new Map<string, Entry>());
  return { board, drag, know: (list: Entry[]) => { entries.current = new Map(list.map((e) => [e.id, e])); }, wasDrag: () => dropped.current };
}
