"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import "./required-guide.css";

// One rule for every form: pressing a button never fails silently. The page goes back to the first field that is
// missing, with a small note beside it. Pressing again leads to the next one. Required fields carry a small star.
//  - A form needs only the usual `required` attributes, with or without `noValidate`.
//  - <fieldset data-require-one> needs at least one ticked box.
//  - <button data-needs="id"> cannot work yet: a press leads to what is missing in the element with that
//    id (a field, a form, or a button that has to be pressed first).
// A server error that appears outside the visible part of the page is brought into view as well.

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Target = Control | HTMLFieldSetElement | HTMLButtonElement;
type Gap = { target: Target; label: string; text: string };

const isControl = (e: Element): e is Control => e.matches("input,select,textarea");
const isChoice = (e: Element) => e.matches("[type=radio],[type=checkbox]");

function labelOf(target: Target) {
  const group = target instanceof HTMLFieldSetElement ? target
    : target.matches("[type=radio]") ? target.closest<HTMLElement>("fieldset:has(> legend):not(:has([role=radiogroup])),[role=radiogroup]") : null;
  const named = (group ?? target).getAttribute("aria-labelledby");
  const source = group?.querySelector(":scope > legend") ?? (named ? document.getElementById(named) : null)
    ?? (target instanceof HTMLButtonElement ? target : isControl(target) ? target.labels?.[0] : null);
  if (!source) return target.getAttribute("aria-label") ?? "";
  const copy = source.cloneNode(true) as HTMLElement;
  for (const extra of copy.querySelectorAll("input,select,textarea,.hint,.meta,svg,.sr-only")) extra.remove();
  const text = (copy.textContent ?? "").replace(/\s+/g, " ").trim().replace(/\s*:$/, "");
  return text.length > 70 ? text.slice(0, 68).trimEnd() + "…" : text;
}

function problem(e: Control) {
  const v = e.validity, limit = (k: string) => e.getAttribute(k) ?? "";
  if (v.badInput) return "הערך לא תקין";
  if (v.typeMismatch) return e.matches("[type=email]") ? "כתובת האימייל לא נראית תקינה" : "הערך לא תקין";
  if (e.type === "date" && (v.rangeUnderflow || v.rangeOverflow)) {
    const day = (k: string) => limit(k).split("-").map(Number).reverse().join(".");
    return v.rangeOverflow ? `התאריך צריך להיות עד ${day("max")}` : `התאריך צריך להיות ${day("min")} או אחריו`;
  }
  if (v.rangeUnderflow) return `הערך צריך להיות ${limit("min")} או יותר`;
  if (v.rangeOverflow) return `הערך צריך להיות ${limit("max")} או פחות`;
  if (v.tooShort) return `צריך לפחות ${limit("minlength")} תווים`;
  return "הערך לא תקין";
}

const blank = (e: Control) => e.validity.valueMissing || (e.required && !isChoice(e) && !e.matches("[type=password]") && !e.value.trim());

function gapsIn(scope: HTMLElement): Gap[] {
  const form = scope instanceof HTMLFormElement ? scope : null;
  const found: Gap[] = [], groups = new Set<string>();
  for (const e of scope.querySelectorAll<HTMLElement>("input,select,textarea,fieldset[data-require-one]")) {
    if (e instanceof HTMLFieldSetElement) {
      if (!e.matches(":disabled") && !e.querySelector("input:checked")) found.push({ target: e, label: labelOf(e), text: "צריך לבחור לפחות אפשרות אחת" });
      continue;
    }
    if (!isControl(e) || !e.willValidate) continue;
    const missing = blank(e);
    // A form that turned the browser's check off reports formats itself, after sending.
    if (!missing && (e.validity.valid || form?.noValidate)) continue;
    if (e.matches("[type=radio]")) { if (groups.has(e.name)) continue; groups.add(e.name); }
    found.push({ target: e, label: labelOf(e), text: !missing ? problem(e) : e.matches("[type=checkbox]") ? "צריך לסמן כדי להמשיך" : isChoice(e) ? "צריך לבחור תשובה" : "שדה חובה" });
  }
  return found;
}

/** The part that is outlined: the whole question for a choice, the field itself otherwise. */
const frame = (t: Target): Element => t instanceof HTMLFieldSetElement ? t
  : t.matches("[type=radio]") ? t.closest("fieldset:not(.panel),[role=radiogroup]") ?? t.closest("label") ?? t
  : t.matches("[type=checkbox]") ? t.closest("label") ?? t
  : t.matches("[type=file]") ? t.closest(".file-pick,label") ?? t : t;

/** Where the small note is shown: under the field, or at the end of the question. */
const place = (t: Target): Element | null => t instanceof HTMLFieldSetElement ? t
  : t.matches("[type=radio]") ? frame(t) : t.closest(".field,label") ?? t.parentElement;

function unmark(t: Target) {
  frame(t).removeAttribute("data-gap");
  place(t)?.removeAttribute("data-gap-note");
  if (t.dataset.gapInvalid !== undefined) { t.removeAttribute("aria-invalid"); delete t.dataset.gapInvalid; }
}
function mark({ target: t, text }: Gap) {
  if (!(t instanceof HTMLButtonElement)) frame(t).setAttribute("data-gap", "");
  place(t)?.setAttribute("data-gap-note", text);
  if (isControl(t) && !isChoice(t) && !t.hasAttribute("aria-invalid")) { t.setAttribute("aria-invalid", "true"); t.dataset.gapInvalid = ""; }
}
function filled(t: Target) {
  if (t instanceof HTMLButtonElement) return true;
  if (t instanceof HTMLFieldSetElement) return !!t.querySelector("input:checked");
  if (t.matches("[type=checkbox]")) return (t as HTMLInputElement).checked;
  return !blank(t) && (isChoice(t) || !!t.value.trim()) && (t.validity.valid || !!t.form?.noValidate);
}

const GUIDE = "or:guide";
/** For a screen that keeps its own rules, such as the program builder: lead to `target` and say why. */
export function guideTo(target: HTMLElement | null, text: string, label = "") {
  target?.dispatchEvent(new CustomEvent(GUIDE, { bubbles: true, detail: { text, label } }));
}

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function lead(t: Target) {
  for (let d = t.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  const focus = t instanceof HTMLFieldSetElement ? t.querySelector<HTMLElement>("input") ?? t : t;
  frame(t).scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
  focus.focus({ preventScroll: true });
}

export function RequiredGuide() {
  const path = usePathname();
  const [say, setSay] = useState("");
  const current = useRef<Gap | null>(null);

  function show(next: Gap | null) {
    if (current.current) unmark(current.current.target);
    if (next) mark(next);
    current.current = next;
    setSay(next ? [next.text, next.label].filter(Boolean).join(": ") : "");
  }

  // Another page: whatever was missing on the previous one no longer matters.
  useEffect(() => () => show(null), [path]);

  useEffect(() => {
    let timer = 0, watch: MutationObserver | undefined, answer: MutationObserver | undefined, stop = 0;
    const open = (gap: Gap) => { show(gap); lead(gap.target); };
    const click = (e: MouseEvent) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      const needs = button.dataset.needs;
      const scope = needs ? document.getElementById(needs) : null;
      if (!scope) { if (needs) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
      e.preventDefault(); e.stopImmediatePropagation();
      const self = scope.matches("input,select,textarea,button") ? scope as Target : null;
      let gaps = self ? [{ target: self, label: labelOf(self), text: isChoice(self) ? "צריך לסמן כדי להמשיך" : "שדה חובה" }]
        : gapsIn(scope.querySelector("form") ?? scope);
      const next = self instanceof HTMLButtonElement ? self : gaps.length ? null
        : [...scope.querySelectorAll<HTMLButtonElement>("form button:not([type=button]):not(:disabled)"), ...scope.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].find((b) => b !== button);
      // What has to be pressed first was pressed, and its answer is on the way. Nothing else is asked for, and the note goes with the answer.
      const saving = !self && !gaps.length && scope.querySelector("form button:not([type=button]):disabled,[aria-busy=true]");
      if (saving) {
        open({ target: button as HTMLButtonElement, label: "", text: "עוד רגע, השמירה עוד לא הסתיימה" });
        answer?.disconnect();
        answer = new MutationObserver(() => { if (saving.isConnected && saving.matches(":disabled,[aria-busy=true]")) return; answer?.disconnect(); if (current.current?.target === button) show(null); });
        answer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "aria-busy", "data-needs"] });
        return;
      }
      if (next) gaps = [{ target: next, label: "", text: `קודם צריך ללחוץ על "${labelOf(next)}"` }];
      if (gaps.length) open(gaps[0]);
    };
    // The browser's own check found something. Its bubble names one field, in the browser's language, and may be off screen.
    const invalid = (e: Event) => {
      const form = e.target instanceof Element && isControl(e.target) ? e.target.form : null;
      if (!form) return;
      e.preventDefault();
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const gaps = gapsIn(form);
        if (gaps.length) open(gaps[0]);
      });
    };
    const submit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if ((e.submitter as HTMLButtonElement | null)?.formNoValidate) return;
      const gaps = gapsIn(form);
      if (gaps.length) {
        e.preventDefault(); e.stopImmediatePropagation();
        open(gaps[0]);
        return;
      }
      show(null);
      watchErrors();
    };
    function watchErrors() {
      watch?.disconnect(); clearTimeout(stop);
      watch = new MutationObserver(records => {
        for (const r of records) for (const n of r.addedNodes) {
          const alert = n instanceof Element ? n.matches("[role=alert]") ? n : n.querySelector("[role=alert]") : null;
          if (!alert?.textContent?.trim()) continue;
          watch?.disconnect();
          const box = alert.getBoundingClientRect();
          if (box.height && (box.top < 72 || box.bottom > innerHeight - 72)) alert.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
          return;
        }
      });
      watch.observe(document.body, { childList: true, subtree: true });
      stop = window.setTimeout(() => watch?.disconnect(), 20_000);
    }
    const asked = (e: Event) => {
      const target = e.target as Target, { text, label } = (e as CustomEvent<{ text: string; label: string }>).detail;
      open({ target, text, label: label || (text === "שדה חובה" ? labelOf(target) : "") });
    };
    const changed = () => {
      const at = current.current?.target;
      if (at && (!at.isConnected || filled(at))) show(null);
    };
    addEventListener("click", click, true);
    addEventListener("invalid", invalid, true);
    addEventListener("submit", submit, true);
    addEventListener(GUIDE, asked);
    addEventListener("input", changed);
    addEventListener("change", changed);
    return () => {
      removeEventListener("click", click, true); removeEventListener("invalid", invalid, true); removeEventListener("submit", submit, true);
      removeEventListener(GUIDE, asked); removeEventListener("input", changed); removeEventListener("change", changed);
      clearTimeout(timer); clearTimeout(stop); watch?.disconnect(); answer?.disconnect();
    };
  }, []);

  return <p className="sr-only" aria-live="polite" data-required-guide="">{say}</p>;
}
