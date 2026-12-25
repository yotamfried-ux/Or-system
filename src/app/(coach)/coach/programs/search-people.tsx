"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icons";

/** Finds a trainee while the name is typed. Without scripts it is an ordinary search form. */
export function SearchPeople({ initial }: { initial: string }) {
  const router = useRouter(), params = useSearchParams();
  const [q, setQ] = useState(initial), asked = useRef(initial);
  useEffect(() => {
    if (q.trim() === asked.current) return;
    const timer = setTimeout(() => {
      asked.current = q.trim();
      const next = new URLSearchParams(params);
      next.delete("page");
      if (q.trim()) next.set("q", q.trim()); else next.delete("q");
      router.replace("/coach/programs" + (next.size ? "?" + next : ""), { scroll: false });
    }, 250);
    return () => clearTimeout(timer);
  }, [q, params, router]);
  return <form role="search" action="/coach/programs" className="pp-search" onSubmit={(e) => e.preventDefault()}>
    <Icon name="search" size={20} />
    <input className="input" type="search" name="q" value={q} maxLength={100} placeholder="חיפוש מתאמנים" aria-label="חיפוש מתאמנים" onChange={(e) => setQ(e.target.value)} />
  </form>;
}
