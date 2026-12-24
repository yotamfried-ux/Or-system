"use client";
import { useState } from "react";

/** The switch stands before the list and only a phone shows it. */
export function PastDays({ n }: { n: number }) {
  const [shown, setShown] = useState(false);
  return <button type="button" className="btn btn--sm btn--quiet cal-past" aria-pressed={shown} data-shown={shown || undefined} onClick={() => setShown(!shown)}>{n === 1 ? "היום שעבר" : `${n} הימים שעברו השבוע`}</button>;
}
