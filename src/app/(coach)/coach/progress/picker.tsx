"use client";
import { useRouter } from "next/navigation";
import { useRef } from "react";

/** Whose progress. It opens the page at once, and without the script the button does it. */
export function TraineePicker({ value, people }: { value: string; people: { id: string; name: string }[] }) {
  const router = useRouter(), form = useRef<HTMLFormElement>(null);
  return <form ref={form} action="/coach/progress" className="pgr-pick">
    <label htmlFor="pgr-c">מתאמן או מתאמנת</label>
    <select id="pgr-c" name="c" className="select" defaultValue={value} key={value} onChange={(e) => router.push(`/coach/progress?c=${e.target.value}`, { scroll: false })}>
      {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    <noscript><button className="btn btn--sm">הצגה</button></noscript>
  </form>;
}
