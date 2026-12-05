import type { Metadata, Viewport } from "next";
import { hiddenRobots } from "@/lib/robots-policy";
import "@fontsource-variable/noto-sans-hebrew";
import "@fontsource-variable/noto-serif-hebrew";
// Review design directions A/B/C: loaded app-wide (browsers fetch only the faces a page uses). Previously only the three
// redesigned screens imported them, so every other page fell back to system fonts.
import "@fontsource-variable/frank-ruhl-libre";
import "@fontsource-variable/rubik";
import "@fontsource/suez-one";
import "@fontsource-variable/assistant";
import "./globals.css";
import "@/styles/ds.css";
import { variant, variantsEnabled } from "@/lib/variant";
import { ReviewBar } from "@/components/review/review-bar";
import { getSession } from "@/lib/session";
import "@/components/variants/variants.css";

export const metadata: Metadata = {
  title: { default: "OR", template: "%s · OR" },
  description: "אימונים וליווי אישי עם אור",
  robots: hiddenRobots(),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Hebrew-first: the document is RTL; LTR fragments (numbers, emails, English
// names) are isolated where they appear.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const v = await variant();
  // Review mode only: which demo role is signed in, for the "view as" buttons.
  const reviewRole = variantsEnabled() ? await currentDemoRole() : "visitor";
  return (
    <html lang="he" dir="rtl" data-v={v}>
      <body>
        <a className="skip" href="#main">דילוג לתוכן</a>
        {variantsEnabled() && <ReviewBar current={v} role={reviewRole} />}
        {children}
      </body>
    </html>
  );
}

async function currentDemoRole(): Promise<"visitor" | "coach" | "trainee" | "newbie"> {
  const s = await getSession().catch(() => null);
  if (!s) return "visitor";
  if (s.role === "coach") return "coach";
  return s.relationshipId && (s.displayName ?? "").startsWith("רוני") ? "newbie" : "trainee";
}
