import type { Metadata, Viewport } from "next";
import { hiddenRobots } from "@/lib/robots-policy";
import "@fontsource-variable/noto-sans-hebrew";
import "@fontsource-variable/noto-serif-hebrew";
import "./globals.css";
import "@/styles/ds.css";
import { reviewTools } from "@/lib/review";
import { ReviewBar } from "@/components/review/review-bar";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "OR", template: "%s · OR" },
  description: "אימונים וליווי אישי עם אור",
  robots: hiddenRobots(),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Hebrew-first: the document is RTL; LTR fragments (numbers, emails, English
// names) are isolated where they appear.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Review deployment only: which demo role is signed in, for the "view as" buttons. Never rendered in production.
  const review = reviewTools();
  const reviewRole = review ? await currentDemoRole() : "visitor";
  return (
    <html lang="he" dir="rtl">
      <body>
        <a className="skip" href="#main">דילוג לתוכן</a>
        {review && <ReviewBar role={reviewRole} />}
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
