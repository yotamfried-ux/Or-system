"use client";
import Link from "next/link";
import { useState } from "react";
import { axis, monthName } from "@/lib/business-report";
import { money } from "@/lib/price";

const plain = (n: number) => Math.round(n).toLocaleString("he-IL");

/** Income by month, the oldest on the right. A month opens its payments; the same numbers are also a table. */
export function MonthChart({ months, from, to, hrefs }: { months: { month: string; net: number }[]; from: string; to: string; hrefs: Record<string, string> }) {
  const [table, setTable] = useState(false);
  const last = months.at(-1)!.month, values = months.map((m) => m.net / 100), a = axis(values), at = (v: number) => (v - a.min) / (a.max - a.min) * 100;
  const on = months.filter((m) => m.month >= from && m.month <= to), best = Math.max(...values);
  const name = (m: string) => monthName(m) + (m === last ? ", עד היום" : "");
  return <>
    <div className="rp-t"><h2 id="mo-t">הכנסות לפי חודש</h2><button type="button" className="rp-link" onClick={() => setTable(!table)}>{table ? "הצגה כגרף" : "הצגה כטבלה"}</button></div>
    {table ? <div className="rp-table" tabIndex={0} role="region" aria-labelledby="mo-t"><table><thead><tr><th scope="col">חודש</th><th scope="col">הכנסות</th></tr></thead>
      <tbody>{[...months].reverse().map((m) => <tr key={m.month}><th scope="row"><Link href={hrefs[m.month]} scroll={false} prefetch={false} data-drill={m.month}>{monthName(m.month)} {m.month.slice(0, 4)}{m.month === last && " (עד היום)"}</Link></th><td className="num"><bdi>{money(m.net)}</bdi></td></tr>)}</tbody></table></div>
      : <div className="rp-chart" role="group" aria-label="הכנסות לפי חודש, מהחודש הישן בימין לחדש בשמאל">
        <div className="rp-axis num" aria-hidden="true">{a.ticks.map((t) => <span key={t} style={{ bottom: `${at(t)}%` }}><bdi>{plain(t)}</bdi></span>)}</div>
        <div className="rp-plot">
          {a.ticks.map((t) => <span key={t} className={`rp-grid${t === 0 ? " is-zero" : ""}`} style={{ bottom: `${at(t)}%` }} />)}
          {months.map((m, i) => {
            const v = values[i], inside = m.month >= from && m.month <= to;
            // Few months are all labelled; of many, the best and the present one.
            const label = inside && (on.length < 4 || v === best || m.month === last);
            return <Link key={m.month} href={hrefs[m.month]} scroll={false} prefetch={false} data-drill={m.month} className={`rp-bar${inside ? " is-on" : ""}${m.month === last ? " is-part" : ""}${label ? " has-label" : ""}`}
              aria-label={`${name(m.month)}: ${plain(v)} שקלים. לפירוט`}>
              <svg width="24" height="100%" preserveAspectRatio="none" aria-hidden="true">
                {m.month === last && <defs><pattern id="rp-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" /><rect className="hatch" width="3" height="8" /></pattern></defs>}
                <rect className="fill" x="0" width="24" rx="4" y={`${100 - Math.max(at(v), at(0))}%`} height={`${Math.abs(at(v) - at(0))}%`} fill={m.month === last ? "url(#rp-hatch)" : undefined} />
              </svg>
              <span className="rp-val num" style={{ bottom: `calc(${Math.max(at(v), at(0))}% + 2px)` }}><bdi>{plain(v)}</bdi></span>
              <span className="rp-mo"><span className="wide">{monthName(m.month)}</span><span className="narrow">{monthName(m.month, true)}</span>{m.month === last && <small>עד היום</small>}</span>
            </Link>;
          })}
        </div>
      </div>}
  </>;
}
