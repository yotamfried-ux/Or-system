"use client";
import Link from "next/link";

type Entry = { key: string; index: number; url: string | null };
type History = { currentEntry: Entry | null; entries(): Entry[]; traverseTo(key: string): { finished: Promise<unknown> } };

/** The page that was open before this one, in the same part of the application. Steps inside this page (a tab, a filter) are not pages. */
function before(history: History, area: string): Entry | undefined {
  const at = history.currentEntry?.index ?? 0;
  return history.entries().slice(0, at).reverse().find(({ url }) => {
    const path = url && new URL(url).pathname;
    return !!path && path !== location.pathname && (path === area || path.startsWith(area + "/"));
  });
}

/** Back to the page before, as it was left. Without one (a direct link, or a browser that does not tell) it is a link to `parent`. */
export function BackArrow({ parent }: { parent: string }) {
  return <Link className="page-back" href={parent} aria-label="חזרה" onNavigate={(e) => {
    // A part of the page it leads to: the way back is the page itself.
    if (new URL(parent, location.href).pathname === location.pathname) return;
    const history = (window as unknown as { navigation?: History }).navigation;
    const page = history && before(history, "/" + parent.split("/")[1]);
    if (!page) return;
    e.preventDefault();
    history.traverseTo(page.key).finished.catch(() => {});
  }}>
    <svg viewBox="1.5 1.5 21 21" aria-hidden="true" focusable="false"><path d="M3 12h16.5M12 4l8 8-8 8" /></svg>
  </Link>;
}
