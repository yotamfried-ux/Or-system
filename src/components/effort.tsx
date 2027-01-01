"use client";
import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { effortText, rowOf, SCALE } from "@/lib/workout/effort";
import "./effort.css";

/** The scale of RPE in words, opened by the button that is given. `values`: what Or wrote here, marked in the scale. */
export function EffortHelp({ values = [], children }: { values?: number[]; children: ReactNode }) {
  const marked = new Set(values.map(rowOf)), between = values.filter((v) => v > 6 && !Number.isInteger(v));
  return <Dialog.Root>
    <Dialog.Trigger asChild>{children}</Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog dialog--sheet" dir="rtl">
        <Dialog.Title>כמה קשה הסט צריך להיות</Dialog.Title>
        <Dialog.Description>RPE הוא מאמץ מ־1 עד 10. הוא אומר לכמה חזרות נוספות, בטכניקה טובה, עוד יש כוח בסוף הסט.</Dialog.Description>
        <ul className="effort-scale">{SCALE.map((r) => <li key={r.label} className={marked.has(r) ? "is-on" : undefined}>
          <b><bdi dir="ltr" className="num">{r.label}</bdi></b><span>{r.text}{marked.has(r) && <span className="sr-only">, מה שאור כתבה כאן</span>}</span></li>)}</ul>
        {between.map((v) => <p key={v} className="meta"><bdi className="num">{v}</bdi> הוא באמצע: {effortText(v)}.</p>)}
        <p className="meta">זו הערכה, והיא נעשית מדויקת יותר עם הזמן.</p>
        <div className="dialog-actions"><Dialog.Close asChild><button type="button" className="btn btn--primary btn--block">הבנתי</button></Dialog.Close></div>
      </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
