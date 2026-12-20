import type { Metadata, Viewport } from "next";
import { hiddenRobots } from "@/lib/robots-policy";
import Link from "next/link";
import { Wordmark } from "@/components/ui/brand";
import { LeadForm } from "./lead-form";
import { load, type Page } from "./site";
import { Chrome } from "./v5/chrome";
import { Header } from "./v5/header";
import { Hero, Myths, About, Motivation, Timeline, Fit, Testimonials, Closing, Footer } from "./v5/sections";
import { Tracks } from "./v5/tracks";
import { AppPeek } from "./v5/app-peek";
import { QuizSection } from "./v5/quiz";
import { FaqSection } from "./v5/faq";
import "./v5/landing-v5.css";

// V5 is a light-only design: tell browsers not to force-darken it (Samsung Internet / Chrome "dark mode for web contents").
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", colorScheme: "only light" };

export async function generateMetadata(): Promise<Metadata> {
  const p = await load().catch(() => ({ published: false }) as Page);
  const index = process.env.LANDING_INDEXING === "on" && p.published;
  if (!p.published) return { title: "אור · אימונים וליווי אישי", robots: hiddenRobots() };
  const title = p.content.seo?.title || "אור · אימונים וליווי אישי";
  const description = p.content.seo?.description || p.content.hero?.subtitle || "אימונים וליווי אישי עם אור";
  const url = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, locale: "he_IL", type: "website", siteName: "אור", images: [{ url: "/or/og.jpg", width: 1200, height: 630, alt: "אור באימון סקוואט עם מוט" }] }, twitter: { card: "summary_large_image", images: ["/or/og.jpg"] }, robots: index ? { index, follow: index } : hiddenRobots() };
}

export default async function Landing() {
  const p = await load();
  if (!p.published) return <Unpublished />;
  return (
    <div className="v5-root">
      <Chrome />
      <div className="v5-viewport">
        <div className="v5-lp">
          <Header />
          <main id="main">
            <Hero />
            <Myths />
            <About />
            <Tracks />
            <Motivation />
            <Timeline />
            <AppPeek />
            <Fit />
            <Testimonials />
            <QuizSection />
            <FaqSection />
            <Closing />
            {process.env.LEADS_ENABLED === "on" && <div className="v5-lead-slot">
              <h3>מעדיפים שאחזור אליכם?</h3>
              <LeadForm plans={p.plans.map((x) => ({ code: x.code, title: x.title }))} />
            </div>}
          </main>
          <Footer />
        </div>
      </div>
    </div>
  );
}

function Unpublished() {
  return (
    <main id="main" className="lp-unpub">
      <Wordmark size={40} />
      <h1 className="display">הדף עוד לא פורסם</h1>
      <p className="muted">מתאמנים/ות קיימים/ות יכולים/ות להיכנס לחשבון.</p>
      <Link className="btn btn--primary" href="/login">כניסה</Link>
    </main>
  );
}
