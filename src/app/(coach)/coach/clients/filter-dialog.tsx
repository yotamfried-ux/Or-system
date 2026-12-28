"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { Icon } from "@/components/ui/icons";

export type Choice = { value: string; label: string; count?: number };
export type RosterFilter = { q: string; f: string; tier: string; status: string; exp: number; sort: string };

const Choices = ({ name, legend, value, options }: { name: string; legend: string; value: string; options: Choice[] }) =>
  <fieldset className="field"><legend className="label">{legend}</legend><div className="choices">
    {options.map((o) => <label key={o.value} className="choice"><input type="radio" name={name} value={o.value} defaultChecked={o.value === value} /><span>{o.label}{o.count !== undefined && <bdi className="num">{o.count}</bdi>}</span></label>)}
  </div></fieldset>;

/** Every way to narrow the list, behind one button that says how many are on. It is an ordinary form, so the address holds the choice. */
export function FilterDialog({ value, on, show, tiers, statuses, sorts }: { value: RosterFilter; on: number; show: Choice[]; tiers: Choice[]; /** Only the owner has these. */ statuses?: Choice[]; sorts?: Choice[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button type="button" className="btn cl-fbtn"><Icon name="filter" /><span>סינון</span>{on > 0 && <span className="cl-fbtn__n"><bdi className="num">{on}</bdi><span className="sr-only"> פעילים</span></span>}</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog cl-fd" dir="rtl" aria-describedby={undefined}>
          <Dialog.Title>סינון הרשימה</Dialog.Title>
          <form action="/coach/clients" className="stack">
            {value.q && <input type="hidden" name="q" value={value.q} />}
            <Choices name="f" legend="מי" value={value.f} options={show} />
            <Choices name="tier" legend="סוג הליווי" value={value.tier} options={tiers} />
            {statuses && <div className="cl-fd__more">
              <div className="field"><label htmlFor="cl-status">סטטוס</label><select id="cl-status" name="status" className="select" defaultValue={value.status}>{statuses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
              <div className="field"><label htmlFor="cl-exp">מסתיים בתוך (ימים)</label><input id="cl-exp" name="exp" type="number" inputMode="numeric" min="1" max="365" defaultValue={value.exp || ""} className="input" /></div>
            </div>}
            {sorts && <div className="field"><label htmlFor="cl-sort">מיון</label><select id="cl-sort" name="sort" className="select" defaultValue={value.sort}>{sorts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>}
            <div className="dialog-actions"><button className="btn btn--primary">הצגת הרשימה</button><a className="btn btn--quiet" href="/coach/clients">איפוס</a></div>
          </form>
        </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  );
}
