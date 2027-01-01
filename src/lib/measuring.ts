import { TAPE, valueOf, type MetricKey, type MetricRow } from "./measurements";
import type { MeasureKind } from "./rhythm";

/** One round of measuring: the weight first, then the tape from the chest down. */
export const STEPS: MetricKey[] = ["weight", ...TAPE.map((m) => m.key)];
export type Round = {
  steps: MetricKey[];
  /** What was already saved today, before the round was opened. */
  saved: MetricKey[];
  /** Nothing is due: another round because somebody wants one. */
  extra: boolean;
};

/**
 * What to ask for now. Only what is due, or everything when nothing is. Circumferences that were started today are finished today, although the
 * schedule already counts them as measured. `tape` and `all` come from links that ask for more. Without reminders (`due` null) everything is asked.
 */
export function roundOf(due: MeasureKind[] | null, today: MetricRow | undefined, ask: { tape?: boolean; all?: boolean } = {}): Round {
  const done = STEPS.filter((k) => today && valueOf(today, k) !== null), taped = done.filter((k) => k !== "weight").length;
  const tape = !!ask.tape || !!ask.all || !due || due.includes("circumferences") || (taped > 0 && taped < TAPE.length);
  const weight = !!ask.all || !due || due.includes("weight");
  const wanted = STEPS.filter((k) => k === "weight" ? weight || (tape && done.includes("weight")) : tape);
  const extra = !wanted.length || wanted.every((k) => done.includes(k));
  const steps = wanted.length ? wanted : STEPS;
  return { steps, saved: steps.filter((k) => done.includes(k)), extra };
}

/** What is still open. A skipped measure is not asked for again on the same day. */
export const openSteps = (round: Round, skipped: string[]) => round.extra ? [] : round.steps.filter((k) => !round.saved.includes(k) && !skipped.includes(k));

/** Where a round begins or goes on. */
export const firstStep = (round: Round, skipped: string[], typed?: string) => {
  const at = typed ? round.steps.indexOf(typed as MetricKey) : -1;
  return at >= 0 ? at : Math.max(0, round.steps.indexOf(openSteps(round, skipped)[0]));
};
/**
 * The next step that is still open, first onward and then from the start, or null when none is left. `handled` is what was saved or skipped in
 * this round. What was saved before the round was opened is passed over, unless it is another round that somebody asked for.
 */
export function stepAfter(round: Round, at: number, handled: string[]): number | null {
  const open = round.steps.flatMap((k, i) => i !== at && !handled.includes(k) && (round.extra || !round.saved.includes(k)) ? [i] : []);
  return open.find((i) => i > at) ?? open[0] ?? null;
}
