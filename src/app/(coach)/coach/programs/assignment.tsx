"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { formatDate, workoutTime } from "@/lib/dates";
import { Icon } from "@/components/ui/icons";
import type { Impact } from "@/server/coach-training";
import type { Choice } from "./[id]/options";
import { usePicker } from "./[id]/picker";
import { archiveProgram, assignProgram, endAssignment, loadEnding, loadImpact, type Outcome } from "./assignment-actions";
import "./assignment.css";

export const workouts = (n: number) => n === 1 ? "אימון אחד" : `${n} אימונים`;

function Dates({ rows }: { rows: { id: string; name: string; at: string }[] }) {
  return <ul className="as-dates">{rows.map((w) => <li key={w.id}><b>{w.name}</b><span className="meta">{formatDate(w.at, { weekday: "short", day: "numeric", month: "numeric" })} · <bdi className="num">{workoutTime(w.at)}</bdi></span></li>)}</ul>;
}

/** What the new version replaces, in the words the coach needs before she confirms. */
export function ImpactText({ impact }: { impact: Impact }) {
  if (impact.same) return <p>ל<bdi>{impact.client}</bdi> כבר יש את התוכנית הזו, באותה גרסה.</p>;
  const kept = impact.planned.filter((w) => !w.matches), moved = impact.planned.length - kept.length;
  return <div className="stack-sm">
    {impact.replaces.length > 0 ? <>
      <p>גרסה <bdi className="num">{impact.version}</bdi> תחליף את גרסה <bdi className="num">{[...new Set(impact.replaces.map((a) => a.version))].join(", ")}</bdi> אצל <bdi>{impact.client}</bdi>. מה שכבר בוצע נשאר בהיסטוריה כמו שהוא.</p>
      {moved > 0 && <p>{moved === 1 ? "אימון אחד שנקבע יעבור לגרסה החדשה, באותו מועד." : `${moved} אימונים שנקבעו יעברו לגרסה החדשה, באותם מועדים.`}</p>}
      {kept.length > 0 && <div className="banner banner--warn"><Icon name="info" /><div className="stack-sm">
        <span>{kept.length === 1 ? "האימון הזה לא קיים בגרסה החדשה. הוא יישאר בלוח לפי הגרסה הקודמת, עד שמזיזים או מבטלים אותו:" : "האימונים האלה לא קיימים בגרסה החדשה. הם יישארו בלוח לפי הגרסה הקודמת, עד שמזיזים או מבטלים אותם:"}</span>
        <Dates rows={kept} /></div></div>}
    </> : <p>אחרי השיוך משבצים את האימונים בלוח השנה.</p>}
    {impact.others.length > 0 && <p className="meta">גם <bdi>{impact.others.join(", ")}</bdi> נשארת פעילה. אפשר לסיים אותה בנפרד.</p>}
  </div>;
}

export function outcomeText(outcome: Outcome) {
  return [outcome.moved ? `${workouts(outcome.moved)} ${outcome.moved === 1 ? "עבר" : "עברו"} לגרסה החדשה.` : "",
    outcome.kept.length ? `${workouts(outcome.kept.length)} ${outcome.kept.length === 1 ? "נשאר" : "נשארו"} בלוח לפי הגרסה הקודמת: ${outcome.kept.map((w) => `${w.name ?? w.key} ${formatDate(w.scheduled_at, { day: "numeric", month: "numeric" })}`).join(", ")}.` : ""].filter(Boolean).join(" ");
}

/** Assigns a published program. What is known already (the trainee, the program or both) is not asked again. */
export function AssignDialog({ client, program, label, className = "btn btn--sm btn--quiet" }: {
  client?: { id: string; name: string }; program?: { id: string; name: string; version?: number }; label: string; className?: string;
}) {
  const [open, setOpen] = useState(false), changed = useRef(false), router = useRouter();
  const change = (next: boolean) => { setOpen(next); if (!next && changed.current) { changed.current = false; router.refresh(); } };
  return <Dialog.Root open={open} onOpenChange={change}>
    <Dialog.Trigger asChild><button type="button" className={className}>{label}</button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog stack" dir="rtl">
        <Dialog.Title>{program ? `שיוך ${program.name}` : "שיוך תוכנית"}{client ? ` · ${client.name}` : ""}</Dialog.Title>
        <Dialog.Description className="muted">{program ? client ? "מה ישתנה אחרי האישור:" : "בוחרים למי לשייך את התוכנית." : "בוחרים תוכנית שכבר פורסמה."}</Dialog.Description>
        <Assign client={client} program={program} assigned={() => { changed.current = true; }} close={() => change(false)} />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function Assign({ client, program, assigned, close }: { assigned: () => void; client?: { id: string; name: string }; program?: { id: string; name: string; version?: number }; close: () => void }) {
  const kind = program ? "client" : "program";
  const picker = usePicker(kind, null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState<Outcome | null>(null);
  const [turn, setTurn] = useState(0);
  const [pending, start] = useTransition();
  const request = useRef("");
  const relationshipId = client?.id ?? choice?.id, programId = program?.id ?? choice?.id, version = program?.version ?? null;
  const ready = !!relationshipId && !!programId;

  useEffect(() => {
    if (!relationshipId || !programId) return;
    let live = true;
    request.current = crypto.randomUUID();
    void attempt(() => loadImpact(relationshipId, programId, version)).then((r) => {
      if (!live) return;
      if (r.ok) setImpact(r.data); else setProblem(r.message);
    });
    return () => { live = false; };
  }, [relationshipId, programId, version, turn]);
  const again = () => { setProblem(""); setImpact(null); setTurn((n) => n + 1); };

  function confirm() {
    if (!impact || !relationshipId || !programId) return;
    setProblem("");
    start(async () => {
      const r = await attempt(() => assignProgram(request.current, relationshipId, programId, impact.version, impact.replaces.map((a) => a.id)));
      if (r.ok) { assigned(); setDone(r.data); }
      else if (r.code === "assignment_changed") { again(); setProblem(r.message); }
      else setProblem(r.message);
    });
  }

  if (done && impact) return <>
    <p className="banner banner--ok" role="status"><Icon name="check" /><span><bdi>{impact.program}</bdi> שויכה ל<bdi>{impact.client}</bdi>. {outcomeText(done)}</span></p>
    <div className="dialog-actions">
      <Link className="btn btn--primary" href={`/coach/calendar?rel=${relationshipId}#new`} onClick={close}>לשיבוץ אימון</Link>
      <button type="button" className="btn btn--quiet" onClick={close}>סגירה</button>
    </div>
  </>;
  return <>
    {!(client && program) && <div className="stack-sm">
      <label className="field">{kind === "client" ? "חיפוש מתאמנת" : "חיפוש תוכנית"}<input className="input" type="search" {...picker.input} /></label>
      {picker.controls}
      <div className="field"><label htmlFor="as-choice">{kind === "client" ? "מתאמנת" : "תוכנית"}</label>
        <select id="as-choice" className="select" required disabled={pending} value={choice?.id ?? ""} onChange={(e) => {
          setImpact(null); setProblem(""); setChoice(picker.items.find((x) => x.id === e.target.value) ?? null);
        }}>
          <option value="">{kind === "client" ? "בחירת מתאמנת" : "בחירת תוכנית"}</option>
          {[...(choice && !picker.items.some((x) => x.id === choice.id) ? [choice] : []), ...picker.items].map((x) => <option key={x.id} value={x.id}>{x.name}{x.category && ` · ${x.category}`}</option>)}
        </select></div>
    </div>}
    <div aria-live="polite">{impact ? <ImpactText impact={impact} /> : ready && !problem ? <p className="meta">בודקים מה ישתנה…</p> : null}</div>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" /><span>{problem}</span></p>}
    <div className="dialog-actions">
      {!impact?.same && <button type="button" className="btn btn--primary" disabled={pending || (ready && !impact && !problem)} data-needs={ready ? undefined : "as-choice"} onClick={() => impact ? confirm() : again()}>
        {pending ? "משייכת…" : problem && !impact ? "ניסיון נוסף" : impact?.replaces.length ? `החלפה לגרסה ${impact.version}` : "שיוך"}</button>}
      <button type="button" className="btn btn--ghost" onClick={close}>סגירה</button>
    </div>
  </>;
}

export function EndAssignment({ id, program, client }: { id: string; program: string; client: string }) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild><button type="button" className="btn btn--sm btn--ghost">סיום<span className="sr-only"> {program} · {client}</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog stack" dir="rtl">
        <Dialog.Title>לסיים את <bdi>{program}</bdi>?</Dialog.Title>
        <Dialog.Description className="muted">התוכנית לא תהיה זמינה יותר ל<bdi>{client}</bdi>. מה שכבר בוצע נשאר בהיסטוריה.</Dialog.Description>
        <End id={id} close={() => setOpen(false)} />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function End({ id, close }: { id: string; close: () => void }) {
  const [planned, setPlanned] = useState<{ id: string; name: string; at: string }[] | null>(null);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    void attempt(() => loadEnding(id)).then((r) => { if (!live) return; if (r.ok) setPlanned(r.data); else setProblem(r.message); });
    return () => { live = false; };
  }, [id]);
  return <>
    <div aria-live="polite">{!planned ? !problem && <p className="meta">בודקים מה עוד משובץ…</p> : !planned.length ? <p>אין אימונים משובצים מהתוכנית הזו.</p> :
      <div className="banner banner--warn"><Icon name="info" /><div className="stack-sm"><span>{planned.length === 1 ? "האימון הזה יבוטל:" : `${planned.length} האימונים האלה יבוטלו:`}</span><Dates rows={planned} /></div></div>}</div>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" /><span>{problem}</span></p>}
    <div className="dialog-actions">
      <button type="button" className="btn btn--danger" disabled={pending || !planned} onClick={() => start(async () => {
        setProblem("");
        const r = await attempt(() => endAssignment(id));
        if (r.ok) close(); else setProblem(r.message);
      })}>{pending ? "מסיימת…" : "סיום התוכנית"}</button>
      <button type="button" className="btn btn--ghost" onClick={close}>להשאיר</button>
    </div>
  </>;
}

/** Putting a program away can be undone from the same button, so it does not ask. */
export function ArchiveButton({ id, name, archived }: { id: string; name: string; archived: boolean }) {
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  return <>
    <button type="button" className="btn btn--sm btn--quiet" disabled={pending} onClick={() => start(async () => {
      setProblem("");
      const r = await attempt(() => archiveProgram(id, !archived));
      if (!r.ok) setProblem(r.message);
    })}>{archived ? "החזרה מהארכיון" : "העברה לארכיון"}<span className="sr-only"> · {name}</span></button>
    {problem && <span className="error" role="alert" style={{ color: "var(--urgent)" }}>{problem}</span>}
  </>;
}
