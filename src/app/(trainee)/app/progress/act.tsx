"use client";
import Link from "next/link";

/** The one action of the card. When its field is already on the screen it goes straight there, otherwise to the right part. */
export function Act({ href, targets, children }: { href: string; targets: string[]; children: React.ReactNode }) {
  return <Link className="btn btn--primary" href={href} onClick={(e) => {
    const el = targets.map((id) => document.getElementById(id)).find(Boolean);
    if (!el || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (el instanceof HTMLButtonElement) el.click(); else { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
  }}>{children}</Link>;
}
