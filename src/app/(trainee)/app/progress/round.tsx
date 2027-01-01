"use client";
import { attempt } from "@/lib/attempt";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Ask } from "@/components/ask";
import { guideTo } from "@/components/required-guide";
import { Icon } from "@/components/ui/icons";
import guide from "@/content/measurements.json";
import { readMeasuring, writeMeasuring } from "@/lib/device";
import { firstStep, stepAfter, type Round } from "@/lib/measuring";
import { changeText, doubt, METRICS, parsed, refused, withUnit, type Known, type MetricKey } from "@/lib/measurements";
import { dayText } from "@/lib/progress";
import { recordMetrics, setSide } from "./actions";
import { TapeFigure } from "./figures";

const sideName = (s: string) => s === "right" ? "ימין" : "שמאל";
const limbOf = (key: MetricKey) => key === "arm" ? "arm" : key === "thigh" ? "leg" : null;
const how = (key: MetricKey) => key === "weight" ? "בבוקר, לפני אוכל ושתייה, על משטח ישר." : guide.spots[key as keyof typeof guide.spots];
const metric = (key: MetricKey) => METRICS.find((m) => m.key === key)!;
/** A press on a button leaves the field active, so that the phone's keyboard stays open from one measure to the next. */
const hold = (e: React.MouseEvent) => e.preventDefault();

/** Every measure of the round and what became of it. A press leads to one of them, in any order. */
function AllMeasures({ items, left, disabled, pick, landing }: { items: { key: MetricKey; name: string; now: boolean; saved: boolean; state: string }[]; left: number; disabled: boolean; pick: (k: MetricKey) => void; /** Where the focus goes after a choice. */ landing: () => void }) {
  const chose = useRef(false);
  return <Dialog.Root>
    <Dialog.Trigger asChild><button type="button" className="btn btn--quiet btn--block ms-open" disabled={disabled}><span>כל המידות{left > 0 && ` · ${left === 1 ? "נשארה אחת" : `נשארו ${left}`}`}</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog dialog--sheet" dir="rtl" onOpenAutoFocus={() => { chose.current = false; }} onCloseAutoFocus={(e) => { if (chose.current) { e.preventDefault(); landing(); } }}>
        <Dialog.Title>כל המידות</Dialog.Title>
        <Dialog.Description>בוחרים מה למדוד עכשיו.</Dialog.Description>
        <ul className="ms-all">{items.map((m) => <li key={m.key}><Dialog.Close asChild><button type="button" aria-current={m.now ? "step" : undefined} onClick={() => { chose.current = true; pick(m.key); }}>
          <b>{m.name}</b><span className={m.saved ? "is-saved" : undefined}>{m.saved && <Icon name="check" size={18} />}<bdi>{m.state}</bdi></span></button></Dialog.Close></li>)}</ul>
        <div className="dialog-actions"><Dialog.Close asChild><button type="button" className="btn btn--quiet btn--block">סגירה</button></Dialog.Close></div>
      </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}

/**
 * Weight and circumferences in one round, one measure at a time. Each one is saved before the next is shown, so whoever stops loses nothing.
 * `known` is what was saved today before the round was opened. With `hidden` the weight that was saved is never shown, also not here.
 */
export function MeasureRound({ account, today, round: given, known, last, sides, hidden, next, photos }: {
  account: string; today: string; round: Round; known: Partial<Record<MetricKey, number>>; last: Partial<Record<MetricKey, Known>>;
  sides: { arm: string | null; leg: string | null }; hidden: boolean; /** When to measure again, in words. */ next: string; /** The month's photos are due. */ photos: boolean;
}) {
  // The page behind is read again after every save. The round stays as it was opened.
  const [round] = useState(given), [date] = useState(today);
  const [at, setAt] = useState<number | null>(() => firstStep(given, []));
  const [text, setText] = useState<Partial<Record<MetricKey, string>>>({});
  const [saved, setSaved] = useState(known);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [side, setSides] = useState(sides);
  const [picking, setPicking] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [news, setNews] = useState<{ ok: boolean; text: string } | null>(null);
  const [fixing, setFixing] = useState(false);
  /** Saved in this round, on this screen. */
  const [now, setNow] = useState<MetricKey[]>([]);
  const field = useRef<HTMLInputElement>(null), done = useRef<HTMLHeadingElement>(null);

  // What this device kept from earlier today: go on from there.
  useEffect(() => {
    const draft = readMeasuring(account, date);
    setSkipped(draft.skipped);
    if (draft.typed) setText({ [draft.typed.key]: draft.typed.text });
    if (draft.skipped.length || draft.typed) setAt(firstStep(round, draft.skipped, draft.typed?.key));
  }, [account, date, round]);
  useEffect(() => { (at === null ? done : field).current?.focus({ preventScroll: true }); if (at === null) scrollTo({ top: 0 }); }, [at]);

  const key = at === null ? null : round.steps[at], limb = key && limbOf(key), chosen = limb && side[limb];
  const name = (k: MetricKey) => { const l = limbOf(k), s = l && side[l]; return metric(k).label + (s ? ` ${sideName(s)}` : ""); };
  const keep = (skips: string[], typed: string) => writeMeasuring(account, { date, skipped: skips, typed: key && typed.trim() ? { key, text: typed } : null });
  const type = (value: string) => { if (busy || !key) return; setText({ ...text, [key]: value }); setAsked(null); setError(""); keep(skipped, value); };

  const go = (to: number | null) => { setAsked(null); setPicking(false); setError(""); setFixing(false); setAt(to); };
  const following = key === null ? null : stepAfter(round, at!, [...now, ...skipped]);
  const onward = () => go(fixing ? null : following);
  const choose = async (s: "right" | "left") => {
    setBusy(true);
    const r = await attempt(() => setSide(limb!, s));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setError(""); setSides({ ...side, [limb!]: s }); setPicking(false); field.current?.focus();
  };
  const save = async (value: number, same = false) => {
    setBusy(true); setError(""); setAsked(null);
    const r = await attempt(() => recordMetrics({ date, weight: key === "weight" ? value : null, steps: null, bodyFat: null, circumferences: key === "weight" ? {} : { [key!]: value } }));
    setBusy(false);
    // Nothing moves on before the answer. The number stays in the field and on this device.
    if (!r.ok) { keep(skipped, same ? String(value) : text[key!] ?? ""); setText({ ...text, [key!]: same ? String(value) : text[key!] }); return setError(r.message); }
    const skips = skipped.filter((k) => k !== key);
    setSaved({ ...saved, [key!]: value }); setNow([...now, key!]); setSkipped(skips); setText({ ...text, [key!]: undefined }); keep(skips, "");
    setNews({ ok: true, text: `${name(key!)}: נשמר${same ? ", בלי שינוי" : ""}` });
    onward();
  };
  const submit = (sure = false) => {
    if (busy || !key) return;
    if (limb && !chosen) return; // The question is a required field, so the shared rule has already led to it.
    const v = parsed(text[key]);
    if (v === null) return guideTo(field.current, "למלא מספר, או ללחוץ על דילוג");
    const why = refused(key, v); if (why) return guideTo(field.current, why);
    const question = doubt(key, v, last[key]);
    if (question && !sure) return setAsked(question);
    void save(v);
  };
  const skip = () => {
    if (busy || !key) return;
    const skips = [...skipped.filter((k) => k !== key), key];
    setSkipped(skips); setText({ ...text, [key]: undefined }); keep(skips, "");
    setNews({ ok: false, text: `${name(key)}: דולג` });
    onward();
  };

  const kept = (k: MetricKey) => saved[k] !== undefined || round.saved.includes(k);
  const left = round.steps.filter((k) => !kept(k) && !skipped.includes(k)).length;
  const all = <AllMeasures left={left} disabled={busy} landing={() => field.current?.focus()} pick={(k) => { setNews(null); go(round.steps.indexOf(k)); }}
    items={round.steps.map((k) => ({ key: k, name: name(k), now: k === key, saved: kept(k), state: text[k]?.trim() ? "הוקלד, עוד לא נשמר" : kept(k) ? (k === "weight" && hidden) || saved[k] === undefined ? "נשמר" : withUnit(k, saved[k]) : skipped.includes(k) ? "דולג" : "עוד לא נמדד" }))} />;

  if (at === null || !key) {
    const list = round.steps.filter((k) => saved[k] !== undefined || (k === "weight" && hidden && round.saved.includes(k)));
    return (
      <div className="ms-page">
        <div className="ms-done"><h1 ref={done} tabIndex={-1} className="display">{list.length ? "המדידה נשמרה" : "לא נרשמה מידה"}</h1>
          <p className="muted">{list.length ? "אור רואה את המדידות. תמונות רק אם בחרת לשתף." : "אפשר למדוד בכל זמן, ואפשר להתקדם גם בלי מדידה."}</p></div>
        {list.length > 0 && <section className="panel" aria-label="מה נשמר היום"><ul className="pg-facts">{list.map((k) => {
          const secret = k === "weight" && hidden, value = saved[k], before = last[k];
          return <li key={k}><div><b>{name(k)}</b>{!secret && value !== undefined && <span className="muted">{before ? `${changeText(k, value, before.value)} מהפעם הקודמת` : "נקודת ההתחלה"}</span>}</div>
            <b>{secret || value === undefined ? "נשמר" : <bdi>{withUnit(k, value)}</bdi>}</b>
            <button type="button" className="btn btn--sm btn--ghost" aria-label={`תיקון ${name(k)}`} onClick={() => { go(round.steps.indexOf(k)); setNews(null); setFixing(true); if (!secret && value !== undefined) setText({ ...text, [k]: String(value) }); }}>תיקון</button></li>;
        })}</ul></section>}
        <p className="muted ms-done">{list.includes("weight") && "משקל משתנה מיום ליום. מה שמלמד הוא הכיוון לאורך זמן. "}{next}</p>
        <Link className="btn btn--primary btn--block" href="/app/progress">להתקדמות שלי</Link>
        {round.steps.some((k) => !kept(k)) && round.steps.length > 1 && all}
        {photos && <Link className="btn btn--quiet btn--block" href="/app/progress?part=photos">הוספת תמונות</Link>}
        {round.steps.length === 1 && <Link className="btn btn--quiet btn--block" href="/app/progress?part=measure&tape=1">למדוד גם היקפים</Link>}
      </div>
    );
  }

  const before = last[key], shown = parsed(text[key]), already = saved[key], one = round.steps.length === 1;
  const back = round.steps.findLastIndex((_, i) => i < at);
  return (
    <div className="ms-page">
      <header className="ms-top"><h1>מדידה{!one && <>, <bdi>{at + 1}</bdi> מתוך <bdi>{round.steps.length}</bdi></>}</h1>
        <Link className="btn btn--sm btn--ghost" href="/app/progress">להמשיך אחר כך</Link></header>
      {!one && <div className="ms-dots" aria-hidden="true">{round.steps.map((k, i) => <i key={k} className={i === at ? "is-now" : saved[k] !== undefined || round.saved.includes(k) ? "is-done" : skipped.includes(k) ? "is-skipped" : ""} />)}</div>}
      {!one && !fixing && all}
      <section className="panel" aria-labelledby="ms-t">
        <form className="ms" noValidate aria-busy={busy} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="ms__fig"><TapeFigure spot={key} side={chosen} /></div>
          <div className="ms__q">
            <h2 id="ms-t">{name(key)}</h2>
            <p className="muted" id="ms-how">{how(key)}</p>
            {limb && (!chosen || picking) && <fieldset className="field"><legend>{limb === "arm" ? "באיזו יד למדוד תמיד?" : "באיזו רגל למדוד תמיד?"}</legend>
              <div className="choices">{(["right", "left"] as const).map((s) => <label key={s} className="choice"><input type="radio" name="side" required disabled={busy} checked={chosen === s} onChange={() => choose(s)} onClick={() => { if (chosen === s) setPicking(false); }} /><span>{sideName(s)}</span></label>)}</div>
              <span className="hint">תמיד באותו צד, כדי שאפשר יהיה להשוות.{chosen ? " אחרי שינוי הצד, ההשוואה למדידות קודמות פחות מדויקת." : ""}</span></fieldset>}
            <div className="ms__in"><input id="ms-value" ref={field} className="input num" inputMode="decimal" autoComplete="off" enterKeyHint="next" aria-label={`${name(key)} (${metric(key).unit})`} aria-describedby="ms-how ms-before" value={text[key] ?? ""} onChange={(e) => type(e.target.value)} /><span aria-hidden="true">{metric(key).unit}</span></div>
            <p className="meta" id="ms-before">{key === "weight" && hidden ? "המשקל מוסתר בדף ההתקדמות שלך." : already !== undefined ? <>היום כבר נרשם <bdi>{withUnit(key, already)}</bdi>. מספר חדש יחליף אותו.</>
              : before ? <>בפעם הקודמת ({dayText(before.date, today)}): <bdi>{withUnit(key, before.value)}</bdi></> : "עוד לא נמדד"}</p>
            <p className="ms__diff">{before && shown !== null && !Number.isNaN(shown) && !refused(key, shown) && `${changeText(key, shown, before.value)} מהפעם הקודמת`}</p>
            {error && <p className="banner banner--urgent" role="alert">{error}</p>}
            {asked ? <Ask title="המספר הזה נכון?" yes="כן, לשמור" no="תיקון" onYes={() => submit(true)} onNo={() => { setAsked(null); field.current?.focus(); }}><p>{asked}</p></Ask> : <>
              <button className="btn btn--primary btn--block" aria-disabled={busy} onMouseDown={hold}>{busy ? "שומר…" : error ? "לנסות שוב" : fixing || following === null ? "סיום" : "הבא"}</button>
              <div className="ms__more">
                {before && !(limb && !chosen) && <button type="button" className="btn btn--sm btn--quiet" aria-disabled={busy} onMouseDown={hold} onClick={() => { if (!busy) void save(before.value, true); }}>בלי שינוי</button>}
                <button type="button" className="btn btn--sm btn--ghost" aria-disabled={busy} onMouseDown={hold} onClick={skip}>דילוג</button>
                {back >= 0 && !fixing && <button type="button" className="btn btn--sm btn--ghost" aria-disabled={busy} onMouseDown={hold} onClick={() => { if (!busy) { setNews(null); go(back); } }}>חזרה</button>}
              </div></>}
            {limb && chosen && !picking && <button type="button" className="btn btn--sm btn--ghost ms__side" onClick={() => setPicking(true)}>שינוי צד</button>}
          </div>
        </form>
      </section>
      {/* The focus stays in the same field, so the next question is also said here. */}
      <p className="ms-news meta" role="status">{news && <>{news.ok && <Icon key={news.text} name="check" size={18} />}<span>{news.text}</span><span className="sr-only">. עכשיו {name(key)}, {at + 1} מתוך {round.steps.length}. {how(key)}</span></>}</p>
    </div>
  );
}
