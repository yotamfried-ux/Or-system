import { reviewDesigns, reviewScreens, reviewLink } from "@/lib/review-screens";
import manifest from "../../../public/review-shots/manifest.json";

// /llms.txt (llmstxt.org convention): a plain-text map of the review site for AI assistants and testing tools.
// Review deployment only (synthetic data); 404 elsewhere so a real launch never exposes demo-role links.
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  if (!(process.env.REVIEW_DEPLOYMENT === "on" || process.env.NODE_ENV !== "production")) return new Response("Not found", { status: 404 });
  const origin = new URL(request.url).origin;
  const L: string[] = [];
  L.push("# Or · training and coaching system (review site)", "");
  L.push("> Review version of a Hebrew (right-to-left) web app for a personal fitness coach, Or, and her trainees. All data is synthetic: no real clients, payments or messages are sent. Every action is safe to try. The goal is a design and usability review: four design directions are offered side by side.", "");
  L.push("## How to open any screen without logging in", "");
  L.push("Add two query parameters to any address. They take effect on that single request, no cookies or buttons needed (in a real browser the choice is then remembered while you click around):", "");
  L.push("- `v` = design: " + reviewDesigns.map(([v, , en]) => `\`${v}\` (${en})`).join(", "));
  L.push("- `as` = role: `visitor` (public site, logged out), `coach` (the business owner's workspace), `trainee` (a trainee, Noa), `newbie` (a trainee on first login)", "");
  L.push(`Example: ${origin}${reviewLink("/coach", "c", "coach")}`, "");
  L.push("Without `as`, protected pages redirect to the login page. A human-friendly version of this map: " + origin + "/review/map", "");
  for (const [v, he, en] of reviewDesigns) {
    L.push(`## Design ${v}: ${en} (${he})`, "");
    for (const g of reviewScreens) for (const s of g.items) L.push(`- [${g.en} · ${s.en}](${origin}${reviewLink(s.path, v, g.as)})`);
    L.push("");
  }
  L.push("## Screenshots", "");
  L.push(`Full-page screenshots of every screen above, in every design, at phone (390px) and desktop (1440px) width. Captured ${manifest.capturedAt.slice(0, 10)} from commit ${manifest.commit}. Gallery: ${origin}/review/shots`, "");
  for (const s of manifest.shots) L.push(`- [${s.v} · ${s.role} · ${s.screen} · ${s.width}px](${origin}${s.file})`);
  L.push("");
  L.push("## Things to try (browser agents)", "");
  L.push("- As `trainee`: open today's workout from the Today screen, start it, mark sets done, finish it and answer the check-in questionnaire.");
  L.push("- As `trainee`: send a message to the coach; review progress and the health declaration.");
  L.push("- As `coach`: open a client from the clients list, review the profile tabs, schedule a workout in the calendar.");
  L.push("- As `coach`: build a program with one exercise, publish it and assign it to a trainee.");
  L.push("- As `coach`: invite a new trainee; download the customers Excel file from Reports.");
  L.push("- As `visitor`: read the landing page and send an inquiry form.");
  L.push("- As `newbie`: complete onboarding (details, health declaration, terms).", "");
  L.push("## Notes for reviewers", "");
  L.push("- Text in [square brackets] is placeholder copy awaiting the coach's wording; images are temporary AI images without faces.");
  L.push("- The dark strip at the top is review-only navigation (design and role switcher) and will not exist in the real product.");
  L.push("- Not built yet: progress photos, landing-page editor, booking-policy editor, payments, group workouts.");
  return new Response(L.join("\n") + "\n", { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300", "x-robots-tag": "noindex" } });
}
