import {MeasurementDate} from "@/components/measurement-date";
import {measurementPhotoCounts,monthPhotos,photoMonths,type GalleryQuery} from "@/server/gallery";
import {Collection} from "@/components/collection/field";
import Link from "next/link";
import { Upload } from "@/components/media";
import { Gallery } from "@/components/gallery";
import { preferences, readPage } from "@/server/trainee";
import { pendingNotice } from "@/server/collection";
import { readWeeks } from "@/server/program";
import { everTrained, strengthDays, strengthMonths } from "@/server/strength";
import measurements from "@/content/measurements.json";
import { requireService } from "@/lib/session";
import { requestDb } from "@/lib/db/server";
import { must } from "@/lib/db/must";
import { localDate, photoMonth, weekRange } from "@/lib/dates";
import { roundOf } from "@/lib/measuring";
import { dateText, METRICS, neighbours, numberText, seriesOf, TAPE, valueOf, withUnit } from "@/lib/measurements";
import { dayText, strengthOf } from "@/lib/progress";
import { measureNow } from "@/lib/rhythm";
import {measurementSchedule} from "@/server/measurement-schedule";
import { Fold } from "@/components/ui/fold";
import { LineChart } from "@/components/ui/line-chart";
import { MetricView } from "@/components/ui/metric-view";
import { PageTitle } from "@/components/ui/page-title";
import { MeasureCard } from "./measure-card";
import { MeasureRound } from "./round";
import { MetricsForm } from "./metrics-form";
import { begun, Overview, Suns } from "./overview";
import { RowActions, type HistoryRow } from "./row-actions";
import { PhotoSlots } from "./photo-slots";
import { WeightChoice } from "./weight-choice";
import "./progress.css";

export const metadata = { title: "התקדמות" };
const parts = ["rhythm", "strength", "results", "photos", "measure", "entry"] as const;
type Part = (typeof parts)[number];
const angles = [["front", "חזית"], ["side", "פרופיל"], ["back", "גב"]] as const;
const columns = "measured_on, updated_at, weight_kg, steps, body_fat_percent, circumferences_cm, note";
const home = "/app/progress";

/** Older links carry only what they filter, so they still open the part they belong to. Without a part it is what changed. */
function partOf(q: GalleryQuery): Part | null {
  return parts.find((key) => key === q.part) ?? (q.measures ? "results" : q.against || q.months || q.legacy || q.videos || q.month ? "photos" : q.tape || q.all ? "measure" : q.exercise ? "strength" : null);
}

type Due = Awaited<ReturnType<typeof measurementSchedule>>;
const measured = (due: Due) => due.filter((d) => d.kind !== "photos");
const askedNow = (due: Due) => due.length ? due.flatMap((d) => d.due ? [d.kind] : []) : null;
/** "המשקל הבא ב־2.1, ההיקפים ב־26.1." */
const nextText = (due: Due, today: string) => { const later = measured(due).filter((d) => !d.due);
  return later.length ? later.map((d) => d.kind === "weight" ? `המשקל הבא ב־${dayText(d.dueOn, today)}` : `ההיקפים ב־${dayText(d.dueOn, today)}`).join(", ") + "." : ""; };
/** The set of three may be started on one day and finished on another: a set that was started is finished first. */
function photosWanted(due: Due, taken: { angle: string }[]): string | null {
  const photos = due.find((d) => d.kind === "photos"), missing = angles.filter(([a]) => !taken.some((p) => p.angle === a)).map(([, label]) => label);
  const begunSet = missing.length > 0 && missing.length < 3;
  if (!photos?.due && !begunSet) return null;
  return begunSet ? `חסר: ${missing.join(", ")}` : !photos?.last ? "חזית, פרופיל וגב" : `צילום אחרון ${dateText(photos.last)}`;
}
/** The weight does not leave the server when it is hidden. That there is one stays known, so that a correction does not lose it. */
const seen = (rows: HistoryRow[], hidden: boolean) => hidden ? rows.map((r) => ({ ...r, weight_kg: null, secret: r.weight_kg !== null })) : rows;

export default async function TraineeProgress({searchParams}:{searchParams:Promise<GalleryQuery>}) {
  const s = await requireService();
  if (!s.relationshipId) return <div className="panel empty"><h3>החשבון עוד לא מחובר לאור</h3></div>;
  const id = s.relationshipId, storeDb = await requestDb(), today = localDate(new Date()), query = await searchParams, part = partOf(query);
  const metrics = async (limit: number, offset = 0) => must(await storeDb.from("progress_metrics").select(columns).eq("relationship_id", id).order("measured_on", { ascending: false }).limit(limit).offset(offset)) as HistoryRow[];
  const page = (children: React.ReactNode) => <div className="pg">{children}</div>;

  if (!part) {
    const [prefs, rows, due, weeks, months, lifted, taken, trained] = await readPage(async () => {
      const [prefs, rows, due, weeks, months, lifted] = await Promise.all([preferences(id), metrics(130), measurementSchedule(id), readWeeks(id, weekRange().start, 8), photoMonths(id), strengthMonths(id)]);
      // Asked only when the answer matters: which photos of a set that was started are missing, and whether anything was done before all of this.
      const some = months[0]?.month.startsWith(today.slice(0, 7)) && months[0].angles < 3;
      return [prefs, rows, due, weeks, months, lifted, some ? await monthPhotos(id, today.slice(0, 7)) : [], !!(rows.length || months.length || lifted.length) || await everTrained(id)] as const;
    });
    const hidden = !!prefs?.hide_weight, asked = askedNow(due), round = roundOf(asked, rows.find((r) => r.measured_on === today));
    const cadence = measured(due).map((d) => `${d.label} ${d.cadence}`).join(" · "), now = (asked ?? []).filter((k) => k !== "photos");
    return page(<Overview weeks={weeks} strength={strengthOf(lifted)} rows={seen(rows, hidden)} hidden={hidden} months={months} wanted={photosWanted(due, taken)} today={today}
      ever={trained}
      card={<MeasureCard account={s.userId} today={today} round={round} reminders={due.length > 0} title={now.length ? measureNow(now) : "מדידה"}
        detail={due.length ? cadence : "תזכורות מדידה מופיעות כשיש מסלול פעיל שאינו מוקפא. אפשר למדוד גם בלעדיהן."} next={nextText(due, today)} />} />);
  }
  if (part === "rhythm") {
    const weeks = begun(await readPage(() => readWeeks(id, weekRange().start, 16)));
    return page(<Rhythm weeks={weeks} today={today} />);
  }
  if (part === "strength") {
    const picked = typeof query.exercise === "string" && /^[0-9a-f-]{36}$/i.test(query.exercise) ? query.exercise : null;
    const [list, days] = await readPage(async () => {
      const list = strengthOf(await strengthMonths(id)), one = list.find((x) => x.id === picked) ?? list[0];
      return [list, one ? await strengthDays(id, one.id) : []] as const;
    });
    return page(<Strong list={list} picked={list.find((x) => x.id === picked) ?? list[0]} days={days} today={today} />);
  }
  if (part === "results") {
    const at = typeof query.measures === "string" && /^[1-9]\d{0,6}$/.test(query.measures) ? Number(query.measures) : 1, from = (at - 1) * 60;
    const [prefs, recent, rows, counts] = await readPage(async () => {
      const [prefs, recent] = await Promise.all([preferences(id), metrics(400)]);
      // One more than the page: it says whether there is another page, and what the last row is compared with.
      const rows = from + 61 <= recent.length || recent.length < 400 ? recent.slice(from, from + 61) : await metrics(61, from);
      return [prefs, recent, rows, await measurementPhotoCounts(id, rows.slice(0, 60))] as const;
    });
    const hidden = !!prefs?.hide_weight;
    return page(<Results recent={seen(recent, hidden)} result={seen(rows, hidden)} counts={counts} page={at} today={today} query={query} hidden={hidden} />);
  }
  if (part === "photos") {
    const month = photoMonth(query.month, today) ?? today.slice(0, 7);
    const [prefs, taken] = await readPage(() => Promise.all([preferences(id), monthPhotos(id, month), pendingNotice("progress_media")]));
    return page(<Photos id={id} month={month} today={today} taken={taken} premium={prefs?.tier === "premium"} query={query} />);
  }

  const [prefs, stored, due] = await readPage(() => Promise.all([preferences(id), metrics(400), measurementSchedule(id), pendingNotice("measurement")]));
  const hidden = !!prefs?.hide_weight, rows = seen(stored, hidden);
  if (part === "entry") return page(<>
    <PageTitle parent={`${home}?part=measure`}>רישום מדידה</PageTitle>
    <Collection point="measurement"><section className="panel"><MetricsForm today={today} last={neighbours(rows, "9999-12-31")} /></section></Collection>
  </>);
  const mine = rows.find((r) => r.measured_on === today), ask = { tape: query.tape === "1", all: query.all === "1" };
  const round = roundOf(askedNow(due), stored.find((r) => r.measured_on === today), ask);
  return page(
    <Collection point="measurement">
      <MeasureRound key={`${ask.tape}${ask.all}`} account={s.userId} today={today} round={round} last={neighbours(rows, today)} sides={{ arm: prefs?.arm ?? null, leg: prefs?.leg ?? null }} hidden={hidden}
        known={Object.fromEntries(round.saved.flatMap((k) => { const v = mine && valueOf(mine, k); return v == null ? [] : [[k, v]]; }))}
        next={nextText(due, today)} photos={!!due.find((d) => d.kind === "photos")?.due} />
      <MeasureGuide due={due} name={s.displayName ?? ""} since={prefs?.starts_on ?? null} />
    </Collection>);
}

function MeasureGuide({ due, name, since }: { due: Due; name: string; since: string | null }) {
  // The guide's own sentence offers two intervals. The reminders follow the one Or set, so the guide shows that one.
  const rhythm = due.length ? `כל כמה זמן מודדים: ${due.map((d) => `${d.label} ${d.cadence}`).join(", ")}. אלה התדירויות שלפיהן מגיעות התזכורות.` : "כל כמה זמן מודדים: לפי התזכורות שמופיעות בדף ההתקדמות.";
  return (
    <div className="ms-page">
      <p className="meta ms-done"><Link className="tap" href={`${home}?part=entry`}>תאריך אחר, צעדים, אחוז שומן או תחושה</Link></p>
      <Fold title={measurements.guide[0]}>
        {measurements.guide.slice(1).map(line=><p key={line}>{/^\d/.test(line)?<b>{line}</b>:line.startsWith("כל כמה זמן מודדים")?rhythm:line}</p>)}
        <p className="meta">{name} · תחילת ליווי {since?dateText(since):"טרם נקבע"}</p>
      </Fold>
    </div>
  );
}

function Rhythm({ weeks, today }: { weeks: Parameters<typeof Suns>[0]["weeks"]; today: string }) {
  const counted = weeks.slice(0, -1).some((w) => w.progress.planned);
  return (
    <>
      <PageTitle parent={home}>התמדה</PageTitle>
      <section className="panel pg-card" aria-label="השבועות האחרונים">
        {counted ? <Suns weeks={weeks} today={today} /> : <p className="pg-soft">אחרי השבוע הראשון יופיעו כאן השבועות זה לצד זה.</p>}
        <p className="muted">כל שמש היא שבוע. היא עולה לפי האימונים שהושלמו מתוך מה שתוכנן.</p>
      </section>
      <section className="panel" aria-labelledby="how-t"><h2 id="how-t">איך זה נספר</h2>
        <ul className="pg-facts pg-facts--text">{[["ימי מנוחה", "לא נספרים. הם חלק מהתוכנית."], ["הקפאה", "ימים של הקפאה לא נכנסים לחישוב."], ["אימון שהוזז", "נספר בשבוע שאליו עבר."], ["אימון שבוטל", "לא נספר."], ["שבוע קשה", "לא מאפס כלום. מה שעשית נשאר."]].map(([t, d]) => <li key={t}><div><b>{t}</b><span className="muted">{d}</span></div></li>)}</ul></section>
    </>
  );
}

function Strong({ list, picked, days, today }: { list: ReturnType<typeof strengthOf>; picked?: ReturnType<typeof strengthOf>[number]; days: { date: string; value: number }[]; today: string }) {
  const kg = (v: number) => `${numberText(v)} ק״ג`, first = days[0], last = days.at(-1);
  const link = (x: (typeof list)[number]) => <Link key={x.id} className="pg-pick" scroll={false} href={`${home}?part=strength&exercise=${x.id}`} aria-current={x === picked ? "true" : undefined}><bdi>{x.name}</bdi></Link>;
  // The chosen exercise is always among the open ones.
  const open = picked && list.indexOf(picked) >= 8 ? [picked, ...list.slice(0, 7)] : list.slice(0, 8), more = list.filter((x) => !open.includes(x));
  return (
    <>
      <PageTitle parent={home}>כוח</PageTitle>
      {!picked || !first || !last ? <section className="panel"><p className="pg-soft">אחרי אימון עם משקל יופיע כאן כל תרגיל.</p></section> : <>
        <nav className="pg-picks" aria-label="איזה תרגיל להציג">{open.map(link)}</nav>
        {more.length > 0 && <Fold className="" title={`עוד ${more.length === 1 ? "תרגיל אחד" : `${more.length} תרגילים`}`}><nav className="pg-picks" aria-label="תרגילים נוספים">{more.map(link)}</nav></Fold>}
        <section className="panel pg-card" aria-labelledby="ex-t">
          <h2 id="ex-t"><bdi>{picked.name}</bdi></h2>
          <p className="mv-now"><b>{first === last ? <bdi>{kg(last.value)}</bdi> : first.value === last.value ? <><bdi>{kg(last.value)}</bdi>, כמו ב־{dayText(first.date, today)}</> : <>מ־<bdi>{numberText(first.value)}</bdi> ל־<bdi>{numberText(last.value)}</bdi> ק״ג</>}</b></p>
          <p className="muted">{first === last ? `נעשה עד עכשיו ביום אחד, ${dayText(first.date, today)}. באימון הבא של התרגיל יופיע כאן קו.` : `המשקל הכבד ביותר בכל אימון, מאז ${dayText(first.date, today)}.`}</p>
          {first !== last && <LineChart points={days} title={picked.name} format={kg} day={(d) => dayText(d, today)} last="האימון האחרון" />}
          {first !== last && <Fold className="" title={days.length > 60 ? "60 האימונים האחרונים" : "כל המספרים"}><table className="dtable"><caption className="sr-only">{picked.name}, לפי תאריך</caption><thead><tr><th scope="col">תאריך</th><th scope="col">משקל</th></tr></thead>
            <tbody>{[...days].reverse().slice(0, 60).map((d) => <tr key={d.date}><td><bdi className="num">{dateText(d.date)}</bdi></td><td><bdi>{withUnit("weight", d.value)}</bdi></td></tr>)}</tbody></table></Fold>}
        </section>
        <p className="meta">אין צורך להוסיף משקל בכל אימון. גם שמירה על אותו משקל היא התקדמות בתוך התוכנית.</p>
      </>}
    </>
  );
}

function Results({ recent, result, counts, page, today, query, hidden }: { recent: HistoryRow[]; result: HistoryRow[]; counts: Map<string, number>; page: number; today: string; query: GalleryQuery; hidden: boolean }) {
  const rows=result.slice(0,60);
  const url=(n:number)=>`/app/progress?part=results&measures=${n}#hist-t`;
  const series=Object.fromEntries(METRICS.map(m=>[m.key,seriesOf(recent,m.key)]));
  return (
    <>
      <PageTitle parent={home}>מדידות גוף</PageTitle>
      <section className="panel" aria-labelledby="res-t"><div className="panel-title"><h2 id="res-t">איך זה משתנה</h2></div>
        {Object.values(series).some(x=>x.length) ? <MetricView series={series} title="לאורך זמן" calm /> : <p className="muted">{hidden && recent.length ? "המשקל מוסתר. מדידות אחרות יופיעו כאן." : "עוד אין מדידות. המדידה הראשונה היא נקודת ההתחלה שלך."}</p>}
      </section>
      <div className="row"><Link className="btn btn--primary" href={`${home}?part=measure&all=1`}>מדידה חדשה</Link><Link className="btn btn--quiet" href={`${home}?part=entry`}>רישום לתאריך אחר</Link></div>
      <WeightChoice key={String(hidden)} hidden={hidden} />
      <section className="panel panel--flush" aria-labelledby="hist-t">
        <div className="panel-title" style={{ padding: "16px 16px 0" }}><h2 id="hist-t">כל המדידות</h2></div>
        {(page>1||result.length>60)&&<nav className="row" style={{padding:16,flexWrap:"wrap"}} aria-label="עמודי מדידות">
          {page>1&&<Link href={url(page-1)}>מדידות חדשות יותר</Link>}
          <span>עמוד {page}</span>
          {result.length>60&&<Link href={url(page+1)}>מדידות קודמות</Link>}
          {page>2&&<Link href={url(1)}>לעמוד הראשון</Link>}
        </nav>}
        {rows.length === 0 ? <p className="muted" style={{ padding: 16 }}>{page>1?"אין מדידות בעמוד זה.":"כאן תופיע כל מדידה, עם אפשרות לתקן אותה."}</p> : (
          <table className="dtable dtable--compact"><caption className="sr-only">מדידות לפי תאריך</caption>
            <thead><tr><th scope="col">תאריך</th><th scope="col">משקל</th><th scope="col">צעדים</th><th scope="col">היקפים (ס״מ)</th><th scope="col">תחושה כללית</th><th scope="col">תיקון</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.measured_on}><td><MeasurementDate row={r} counts={counts} query={query}/></td><td data-label="משקל">{r.weight_kg !== null ? <><bdi className="num">{r.weight_kg}</bdi> ק״ג</> : r.secret ? "מוסתר" : "—"}</td><td data-label="צעדים"><bdi className="num">{r.steps ?? "—"}</bdi></td>
              <td data-label="היקפים (ס״מ)">{TAPE.flatMap((m) => { const x = (r.circumferences_cm as Record<string, number> | null)?.[m.key]; return x === undefined ? [] : `${m.label} ${numberText(x)}`; }).join(" · ") || "—"}</td>
              <td data-label="תחושה כללית" className="pg-note">{r.note || "—"}</td>
              <td className="pg-acts"><RowActions key={r.updated_at} row={r} near={neighbours(result, r.measured_on)} today={today} hidden={hidden} /></td></tr>)}</tbody></table>
        )}
      </section>
    </>
  );
}

function Photos({ id, month, today, taken, premium, query }: { id: string; month: string; today: string; taken: Awaited<ReturnType<typeof monthPhotos>>; premium: boolean; query: GalleryQuery }) {
  const now=today.slice(0,7);
  const beside=(n:number)=>{const [y,m]=month.split("-").map(Number);return photoMonth(new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7),today);};
  const label=month.split("-").reverse().join(".");
  const [before,after]=[beside(-1),beside(1)];
  return (
    <>
      <div className="stack-sm"><PageTitle parent={home}>תמונות</PageTitle><p className="muted">התמונות נשארות אצלך. אור רואה רק מה שבחרת לשתף.</p></div>
      <section className="panel stack" id={"photos-"+month} aria-label={`סט חודשי ${label}`}>
        <h2>תמונות {month===now?"החודש":`של ${label}`}</h2>
        <nav className="pg-month" aria-label="חודש הצילום">
          {before?<Link href={`/app/progress?part=photos&month=${before}`}>לחודש הקודם</Link>:<span/>}
          <b>{label}</b>
          {after?<Link href={`/app/progress?part=photos&month=${after}`}>לחודש הבא</Link>:<span/>}
        </nav>
        <p>{measurements.spots.photos}</p>
        <Collection point="progress_media"><PhotoSlots key={month} month={month} photos={Object.fromEntries(taken.map(p=>[p.angle,p]))}/></Collection>
      </section>
      <section className="panel stack"><h2>השוואה וכל התמונות</h2><Gallery id={id} owner query={query} above={month}/></section>
      {premium&&<section className="panel stack"><h2>סרטוני טכניקה · עד שלושה בשבוע</h2><Collection point="progress_media"><Upload kind="technique_video"/></Collection></section>}
    </>
  );
}
