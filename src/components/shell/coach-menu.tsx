"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useState } from "react";
import { Icon, type IconName } from "@/components/ui/icons";

export const places: [string, IconName, string, string][] = [
  ["/coach/reports", "card", "דוחות העסק", "הכנסות, תשלומים וייצוא"],
  ["/coach/settings", "settings", "הגדרות", "הזזה וביטול, מעקב, אימונים ומחירון"],
  ["/coach/account", "user", "החשבון שלי", "שם, סיסמה וכניסה"],
];

/** Everything outside the bottom bar. */
export function Places({ chosen, signOut }: { chosen?: () => void; signOut: () => Promise<void> }) {
  return <><nav className="morepanel" aria-label="תפריט">
    {places.map(([href, icon, label, about]) => <Link key={href} href={href} onClick={chosen}><Icon name={icon} /><span>{label}<small className="meta">{about}</small></span></Link>)}
  </nav>
  <form action={signOut}><button className="btn btn--quiet" type="submit"><Icon name="logout" />יציאה מהחשבון</button></form></>;
}

/** The menu of the phone opens over the page and closes back to it. Until the page is alive, and with a click that asks for
 *  a new tab, it is an ordinary link to a page with the same places. */
export function CoachMenu({ signOut }: { signOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Link className="btn btn--sm btn--quiet" href="/coach/more" prefetch={false} aria-haspopup="dialog" aria-expanded={open}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); setOpen(true); }}><Icon name="menu" />תפריט</Link>
    <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog dialog--sheet coach-menu" dir="rtl" aria-describedby={undefined}>
        <div className="coach-menu__h"><Dialog.Title>תפריט</Dialog.Title>
          <Dialog.Close asChild><button type="button" className="iconbtn" aria-label="סגירה"><Icon name="x" /></button></Dialog.Close></div>
        <Places chosen={() => setOpen(false)} signOut={signOut} />
      </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
