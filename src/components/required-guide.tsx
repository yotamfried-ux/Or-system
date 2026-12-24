"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import "./required-guide.css";

// One rule for every form: pressing a button never fails silently. If something required is missing, the visitor is
// taken to the first missing field, told what it is and how many are left, and can go on to the next one from there.
//  - A form needs only the usual `required` attributes, with or without `noValidate`.
//  - <fieldset data-require-one> needs at least one ticked box.
//  - <button data-needs="id"> cannot work yet: a press leads to what is missing in the element with that
//    id (a field, a form, or a button that has to be pressed first).
// A server error that appears outside the visible part of the page is brought into view as well.

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Target = Control | HTMLFieldSetElement | HTMLButtonElement;
type Gap = { target: Target; label: string; text: string };
type Guide = { scope: HTMLElement; submitter: HTMLElement | null; gaps: Gap[]; at: Target | null };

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
  : isChoice(t) ? t.closest("fieldset[class]:not(.panel),[role=radiogroup],label") ?? t
  : t.matches("[type=file]") ? t.closest(".file-pick,label") ?? t : t;

function unmark(t: Target) {
  frame(t).removeAttribute("data-gap");
  if ((t as HTMLElement).dataset.gapInvalid !== undefined) { t.removeAttribute("aria-invalid"); delete (t as HTMLElement).dataset.gapInvalid; }
}
function mark(t: Target) {
  frame(t).setAttribute("data-gap", "");
  if (isControl(t) && !isChoice(t) && !t.hasAttribute("aria-invalid")) { t.setAttribute("aria-invalid", "true"); t.dataset.gapInvalid = ""; }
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
  const [guide, setGuide] = useState<Guide | null>(null);
  const current = useRef<Guide | null>(null);

  function show(next: Guide | null) {
    for (const g of current.current?.gaps ?? []) unmark(g.target);
    for (const g of next?.gaps ?? []) if (!(g.target instanceof HTMLButtonElement)) mark(g.target);
    current.current = next;
    setGuide(next);
  }
  function go(gap: Gap) {
    const g = current.current;
    if (g) show({ ...g, at: gap.target });
    lead(gap.target);
  }

  // Another page: whatever was missing on the previous one no longer matters.
  useEffect(() => () => show(null), [path]);

  useEffect(() => {
    let pressed: HTMLElement | null = null, timer = 0, watch: MutationObserver | undefined, stop = 0;
    const open = (scope: HTMLElement, gaps: Gap[], submitter: HTMLElement | null) => {
      show({ scope, gaps, submitter, at: gaps[0].target });
      lead(gaps[0].target);
    };
    const click = (e: MouseEvent) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      pressed = button;
      const needs = button.dataset.needs;
      const scope = needs ? document.getElementById(needs) : null;
      if (!scope) { if (needs) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
      e.preventDefault(); e.stopImmediatePropagation();
      const self = scope.matches("input,select,textarea,button") ? scope as Target : null;
      let gaps = self ? [{ target: self, label: labelOf(self), text: isChoice(self) ? "צריך לסמן כדי להמשיך" : "שדה חובה" }]
        : gapsIn(scope.querySelector("form") ?? scope);
      const next = self instanceof HTMLButtonElement ? self : gaps.length ? null
        : scope.querySelector<HTMLButtonElement>("form button:not([type=button]):not(:disabled),button:not(:disabled)");
      if (next) gaps = [{ target: next, label: labelOf(next), text: "קודם צריך ללחוץ על" }];
      if (gaps.length) open(scope, gaps, button);
    };
    // The browser's own check found something. Its bubble names one field, in the browser's language, and may be off screen.
    const invalid = (e: Event) => {
      const form = e.target instanceof Element && isControl(e.target) ? e.target.form : null;
      if (!form) return;
      e.preventDefault();
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const gaps = gapsIn(form);
        if (gaps.length) open(form, gaps, pressed && form.contains(pressed) ? pressed : null);
      });
    };
    const submit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if ((e.submitter as HTMLButtonElement | null)?.formNoValidate) return;
      const gaps = gapsIn(form);
      if (gaps.length) {
        e.preventDefault(); e.stopImmediatePropagation();
        open(form, gaps, e.submitter);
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
      open(target, [{ target, text, label: label || labelOf(target) }], null);
    };
    const changed = () => {
      const g = current.current;
      if (!g) return;
      // React may first redraw the form, for instance to show a question that depends on this answer.
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const now = current.current;
        if (!now) return;
        if (!now.scope.isConnected || now.gaps.some(x => x.target instanceof HTMLButtonElement)) { show(null); return; }
        const field = now.scope.matches("input,select,textarea");
        const gaps = field ? now.gaps.filter(x => isControl(x.target) && !(x.target.matches("[type=checkbox]") ? (x.target as HTMLInputElement).checked : x.target.value.trim()))
          : gapsIn(now.scope.querySelector("form") ?? now.scope);
        show({ ...now, gaps });
      }, 60);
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
      clearTimeout(timer); clearTimeout(stop); watch?.disconnect();
    };
  }, []);

  if (!guide || !guide.scope.isConnected) return null;
  const { gaps, at, submitter } = guide;
  const index = Math.max(0, gaps.findIndex(g => g.target === at));
  const shown = gaps[index], following = gaps.length > 1 ? gaps[(index + 1) % gaps.length] : null;
  const again = submitter?.isConnected && !submitter.dataset.needs ? submitter : null;
  // Inside a dialog everything outside it is inert, so the guide goes in.
  const dialog = guide.scope.closest<HTMLElement>("[role=dialog]");
  const bar = (
    <div className={dialog ? "rq rq--dialog" : "rq"} data-required-guide="">
      <div className="rq__text" role="status">
        {shown ? <><b>{shown.text}{shown.label && ":"}</b> <span>{shown.label}</span>{gaps.length > 1 && <span className="rq__count">נשארו {gaps.length} שדות להשלמה</span>}</>
          : <b>כל שדות החובה מלאים.</b>}
      </div>
      {!shown && again ? <button type="button" className="btn btn--sm btn--accent" onClick={() => { show(null); again.click(); }}>{again.textContent?.trim() || "המשך"}</button>
        : following && <button type="button" className="btn btn--sm btn--accent" onClick={() => go(following)}>לשדה הבא</button>}
      <button type="button" className="rq__close" aria-label="סגירת ההנחיה" onClick={() => show(null)}>✕</button>
    </div>
  );
  return createPortal(bar, dialog ?? document.body);
}
