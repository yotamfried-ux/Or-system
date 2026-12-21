import {appOrigin} from "@/server/app-origin";
import type { Metadata, Viewport } from "next";
import { hiddenRobots } from "@/lib/robots-policy";
import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { load, type Page } from "./site";
import { LandingView } from "./landing-view";
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", colorScheme: "only light" };

export async function generateMetadata(): Promise<Metadata> {
  const p = await load().catch(() => ({ published: false }) as Page);
  const index = process.env.LANDING_INDEXING === "on" && process.env.REVIEW_DEPLOYMENT!=="on" && p.published;
  if (!p.published) return { title: "אור · אימונים וליווי אישי", robots: hiddenRobots() };
  const title = p.content.seo?.title || "אור · אימונים וליווי אישי";
  const description = p.content.seo?.description || p.content.hero?.subtitle || "אימונים וליווי אישי עם אור";
  const url = appOrigin() ?? "http://127.0.0.1:3000";
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, locale: "he_IL", type: "website", siteName: "אור", images: [{ url: "/or/og.jpg", width: 1200, height: 630, alt: "אור באימון סקוואט עם מוט" }] }, twitter: { card: "summary_large_image", images: ["/or/og.jpg"] }, robots: index ? { index, follow: index } : hiddenRobots() };
}

export default async function Landing() {
  const p = await load();
  if (!p.published) return <Unpublished />;
  return <LandingView p={p}/>;
}

function Unpublished() {
  return (
    <main id="main" className="lp-unpub" data-landing-version="withdrawn">
      <Wordmark size={40} />
      <h1 className="display">הדף עוד לא פורסם</h1>
      <p className="muted">מתאמנים/ות קיימים/ות יכולים/ות להיכנס לחשבון.</p>
      <Link className="btn btn--primary" href="/login">כניסה</Link>
    </main>
  );
}
