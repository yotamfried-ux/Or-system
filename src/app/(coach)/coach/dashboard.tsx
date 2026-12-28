"use client";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icons";

export type Tile = { key: string; anchor: string; label: string; icon: IconName; count: number; note: ReactNode; urgent?: boolean };

/** Four numbers, and under them the list behind the one that is chosen. All the lists are already on the page, so a press shows them at once.
 *  The address remembers the choice, and works without the script too. */
export function Dashboard({ tiles, first, children }: { tiles: Tile[]; first: string; children: Record<string, ReactNode> }) {
  const asked = useSearchParams().get("show"), shown = tiles.some((t) => t.key === asked) ? asked : first;
  const href = (key: string) => `/coach?show=${key}`;
  return (<>
    <nav className="dash" aria-label="תמונת מצב">
      {tiles.map((t) => <a key={t.key} href={href(t.key)} className={`dash__tile${t.urgent ? " is-urgent" : ""}`} aria-current={t.key === shown ? "true" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          const next = new URLSearchParams(location.search);
          next.set("show", t.key);
          for (const page of ["alerts", "today", "urgent"]) next.delete(page);
          history.replaceState(null, "", `/coach?${next}`);
        }}>
        <span className="dash__h"><span className="dash__i"><Icon name={t.icon} size={19} /></span>{t.label}</span>
        <b className="num">{t.count}</b><span className="dash__n">{t.note}</span>
      </a>)}
    </nav>
    {tiles.map((t) => <section key={t.key} className="panel dash__list" id={t.anchor} aria-labelledby={`${t.anchor}-t`} hidden={t.key !== shown}>{children[t.key]}</section>)}
  </>);
}
