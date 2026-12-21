import {appOrigin} from "@/server/app-origin";
import type { MetadataRoute } from "next";

// LP07: indexing only when explicitly enabled for the published public site; review stacks stay noindex.
export const dynamic="force-dynamic";
export default function robots(): MetadataRoute.Robots {
  const on = process.env.LANDING_INDEXING === "on";
  const base = appOrigin() ?? "http://127.0.0.1:3000";
  // Review deployment (synthetic data): fetching is allowed so testing/AI tools can read pages; indexing stays off via
  // the X-Robots-Tag header and the robots meta tag (a Disallow would hide that noindex from crawlers).
  // Google-Extended (Gemini) and URL-context fetchers are named explicitly so no default or cached rule opts them out.
  if (!on && process.env.REVIEW_DEPLOYMENT === "on") return { rules: [{ userAgent: ["Google-Extended", "GoogleAgent-URLContext", "Googlebot", "GoogleOther", "Google-InspectionTool"], allow: "/" }, { userAgent: "*", allow: "/" }] };
  return on ? { rules: [{ userAgent: "*", allow: "/", disallow: ["/app", "/coach", "/api", "/login", "/reset", "/review"] }], sitemap: `${base}/sitemap.xml` } : { rules: [{ userAgent: "*", disallow: "/" }] };
}
