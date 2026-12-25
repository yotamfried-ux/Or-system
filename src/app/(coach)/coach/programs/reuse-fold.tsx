"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { Fold } from "@/components/ui/fold";
import { Icon } from "@/components/ui/icons";
import { useUndo } from "@/components/ui/undo-bar";
import type { Reusable } from "@/server/programs";
import { setReusable } from "./actions";

export function ReuseFold({ items, total, page }: { items: Reusable[]; total: number; page: number }) {
  const undo = useUndo(), router = useRouter();
  const [problem, setProblem] = useState(""), [pending, start] = useTransition();
  const remove = (p: Reusable) => start(async () => {
    setProblem("");
    const r = await attempt(() => setReusable(p.id, false));
    if (!r.ok) return setProblem(r.message);
    undo({ text: `״${p.name}״ הוסרה מהרשימה`, undo: () => setReusable(p.id, true) });
    router.refresh();
  });
  return <Fold title="תוכניות לשימוש חוזר" value={String(total)} open={page > 1}>
    <p className="meta">מופיעות ראשונות כשמעתיקים תוכנית למתאמן אחר. ההסרה מהרשימה לא משנה תוכנית של אף אחד.</p>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{problem}</p>}
    {items.length ? <ul className="pp-reuse">{items.map((p) => <li key={p.id}>
      <Link href={`/coach/programs/${p.id}`}><b><bdi>{p.name}</bdi></b><span className="meta">{p.count === 1 ? "אימון אחד" : `${p.count} אימונים`}</span></Link>
      <button type="button" className="pp-icb" disabled={pending} aria-label={`הסרת ${p.name} מהרשימה`} title="הסרה מהרשימה" onClick={() => remove(p)}><Icon name="trash" size={20} /></button></li>)}</ul>
      : <p className="muted">{page > 1 ? "אין עוד תוכניות." : "עוד אין. אפשר לשמור תוכנית לשימוש חוזר כששולחים אותה."}</p>}
    {(page > 1 || total > page * 30) && <nav className="row" aria-label="עמודי תוכניות לשימוש חוזר">
      {page > 1 && <Link className="btn btn--sm btn--quiet" href={`/coach/programs?reuse=${page - 1}`}>הקודם</Link>}<span className="meta">עמוד {page}</span>
      {total > page * 30 && <Link className="btn btn--sm btn--quiet" href={`/coach/programs?reuse=${page + 1}`}>הבא</Link>}</nav>}
  </Fold>;
}
