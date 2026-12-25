"use client";
import Link from "next/link";

/** The booking form of a day. When it is already open the address does not change, so go back up to it here. */
export function AddLink({ href, children, ...rest }: { href: string; children: React.ReactNode; "aria-label": string }) {
  return <Link {...rest} className="iconbtn cal-day__add" href={href} onClick={(e) => {
    const form = document.getElementById("new");
    if (!form || new URL(href, location.href).search !== location.search) return;
    e.preventDefault();
    form.scrollIntoView({ block: "start" });
    form.querySelector<HTMLElement>("#sc-rel")?.focus({ preventScroll: true });
  }}>{children}</Link>;
}
