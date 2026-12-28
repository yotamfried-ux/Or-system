import Link from "next/link";
import { PageTitle } from "@/components/ui/page-title";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/uuid";
import { requireCoach } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { defaults, reasonsFor } from "@/server/training";
import { areasOf, exercisesOf, identityOf, sentOutcome, sources, traineeProgram } from "@/server/programs";
import { formatDate, formatShortDate, workoutTime } from "@/lib/dates";
import { itemHref } from "@/lib/calendar";
import { besideLetter, daysText } from "@/lib/programs/model";
import { Icon } from "@/components/ui/icons";
import { UndoProvider } from "@/components/ui/undo-bar";
import { Start } from "./start";
import { Builder } from "./builder";
import "../../programs.css";
import "../../assignment.css";
import "./for.css";

export const metadata = { title: "בניית תוכנית" };

export default async function ProgramFor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string; copy?: string }> }) {
  await requireCoach();
  const { id } = await params, sp = await searchParams;
  if (!isUuid(id)) notFound();
  const [prefs, loaded] = await Promise.all([defaults(), asUser(async (db) => {
    const trainee = await traineeProgram(db, id);
    if (!trainee) return null;
    if (trainee.draft) {
      const ids = [...new Set(trainee.draft.workouts.flatMap((w) => w.groups.flatMap((g) => g.exercises.map((e) => e.exercise_id))))];
      return { trainee, exercises: await exercisesOf(db, ids), areas: await areasOf(db) };
    }
    const sent = isUuid(sp.sent) ? await sentOutcome(db, id, sp.sent) : null;
    return { trainee, sent, list: sent ? null : await sources(db, id, "", 1), chosen: isUuid(sp.copy) ? (await sources(db, id, "", 1, sp.copy)).items[0] ?? null : null };
  })]);
  if (!loaded) notFound();
  const { trainee } = loaded, current = trainee.current[0];
  const title = <PageTitle parent="/coach/programs">תוכנית ל<bdi>{trainee.name}</bdi></PageTitle>;

  if (loaded.sent) {
    const { sent } = loaded, one = sent.moved === 1;
    return <div className="stack pp">
      <header className="page-head">{title}</header>
      <section className="panel pp-done pp-narrow" role="status" aria-labelledby="pp-done-t">
        <span className="pp-done__tick"><Icon name="check" size={32} /></span>
        <h2 id="pp-done-t">התוכנית של <bdi>{trainee.name}</bdi> מוכנה</h2>
        {sent.fixed.length > 0 && <><p className="muted">{sent.ahead ? "הימים הקבועים כבר ביומן האונליין, שבוע אחרי שבוע:" : "הימים הקבועים ייכנסו ליומן האונליין כשתהיה חבילה פעילה:"}</p>
          <ul className="pp-fixed">{sent.fixed.map((w) => <li key={w.key}><b>{besideLetter(w.name, w.key)}</b><span>{daysText(w.days)}</span></li>)}</ul></>}
        <p className="muted">{sent.moved ? <>{one ? "האימון שכבר נקבע בלוח עבר" : `${sent.moved} האימונים שכבר נקבעו בלוח עברו`} לתוכנית החדשה, {one ? "באותו מועד" : "באותם מועדים"}.</>
          : sent.fixed.length === sent.workouts ? "אימון פרונטלי משבצים ביומן, בנפרד." : `${sent.fixed.length ? "לשאר האימונים אין יום קבוע, והם" : "אין בתוכנית ימים קבועים. האימונים"} מופיעים אצל המתאמן/ת אחרי שמשבצים אותם ביומן.`}</p>
        {sent.kept.length > 0 && <div className="banner banner--info pp-done__kept"><Icon name="info" /><div className="stack-sm">
          <span>{sent.kept.length === 1 ? "אימון אחד לא קיים בתוכנית החדשה. הוא נשאר בלוח לפי התוכנית הקודמת, עד שמזיזים או מבטלים אותו:" : `${sent.kept.length} אימונים לא קיימים בתוכנית החדשה. הם נשארו בלוח לפי התוכנית הקודמת, עד שמזיזים או מבטלים אותם:`}</span>
          <ul className="as-dates">{sent.kept.map((w) => <li key={w.id}><Link href={itemHref(w.id, w.at)}><b>{w.name}</b></Link><span className="meta">{formatDate(w.at, { weekday: "short", day: "numeric", month: "numeric" })} · <bdi className="num">{workoutTime(w.at)}</bdi></span></li>)}</ul></div></div>}
        {sent.ahead > 0 && <Link className="btn btn--primary" href="/coach/calendar?way=online"><Icon name="calendar" />ליומן האונליין</Link>}
        <Link className={`btn ${sent.ahead ? "btn--quiet" : "btn--primary"}`} href={`/coach/calendar?new=1&rel=${id}#new`}><Icon name="calendar" />שיבוץ אימון פרונטלי</Link>
        <Link className="btn btn--quiet" href="/coach/programs">תוכנית למתאמן אחר</Link>
        <Link className="pp-link" href={`/coach/clients/${id}?tab=training`}><span>לכרטיס של <bdi>{trainee.name}</bdi></span></Link>
      </section></div>;
  }

  if (trainee.draft) return <UndoProvider><Builder key={id + trainee.draft.created_at} trainee={{ id, name: trainee.name }} draft={trainee.draft}
    present={trainee.current.map((c) => c.name)} identities={current ? current.workouts.map((w) => identityOf(current.program, w)) : []}
    exercises={loaded.exercises!} areas={loaded.areas!} prefs={prefs} reasons={await reasonsFor(id, prefs.weeks)} /></UndoProvider>;

  return <UndoProvider><div className="stack pp">
    <header className="page-head"><div>{title}
      <p>{current ? <>עכשיו: <Link href={`/coach/programs/${current.program}?version=${current.version}`}><bdi>{current.name}</bdi></Link>, {current.workouts.length === 1 ? "אימון אחד" : `${current.workouts.length} אימונים`}, מ־<bdi className="num">{formatShortDate(current.since)}</bdi></> : "עוד אין תוכנית"}</p></div></header>
    <Start relationshipId={id} current={!!current} list={loaded.list!} chosen={loaded.chosen!} /></div></UndoProvider>;
}
