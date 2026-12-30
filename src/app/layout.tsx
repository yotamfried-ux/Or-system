import {appOrigin} from "@/server/app-origin";
import type { Metadata, Viewport } from "next";
import { Rubik } from "next/font/google";
import { hiddenRobots } from "@/lib/robots-policy";
import "./globals.css";
import "@/styles/ds.css";
import { demoSite, LIVE_SITE, reviewTools } from "@/lib/review";
import { ReviewBar } from "@/components/review/review-bar";
import { getSession } from "@/lib/session";
import { connection } from "next/server";
import { headers } from "next/headers";
import { EarlyInput } from "@/components/early-input";
import { RequiredGuide } from "@/components/required-guide";

const rubik = Rubik({
  subsets: ["hebrew", "latin"],
  variable: "--font-rubik",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "OR", template: "%s · OR" },
  description: "אימונים וליווי אישי עם אור",
  metadataBase: new URL(appOrigin() ?? "http://127.0.0.1:3000"),
  robots: hiddenRobots(),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", colorScheme: "only light" };

// Hebrew-first: the document is RTL; LTR fragments (numbers, emails, English
// names) are isolated where they appear.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The CSP nonce (src/proxy.ts) is per request, so every page must render dynamically; a prerendered page has no nonce and its scripts are blocked.
  await connection();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // Review deployment only: which demo role is signed in, for the "view as" buttons. Never rendered in production.
  const review = reviewTools();
  const reviewRole = review ? await currentDemoRole() : "visitor";
  return (
    <html lang="he" dir="rtl" className={rubik.variable}>
      <body>
        <EarlyInput nonce={nonce} />
        <a className="skip" href="#main">דילוג לתוכן</a>
        {demoSite() && <aside className="demo-strip" aria-label="אתר הדגמה"><span><b>אתר הדגמה.</b> מה שנרשם כאן לא מגיע לאור.</span> <a href={LIVE_SITE}>לאתר האמיתי</a></aside>}
        {review && <ReviewBar role={reviewRole} />}
        {children}
        <RequiredGuide />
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
