import type { MetadataRoute } from "next";

// LP07: indexing only when explicitly enabled for the published public site; review stacks stay noindex.
export default function robots(): MetadataRoute.Robots {
  const on = process.env.LANDING_INDEXING === "on";
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  return on ? { rules: [{ userAgent: "*", allow: "/", disallow: ["/app", "/coach", "/api", "/login", "/reset", "/review"] }], sitemap: `${base}/sitemap.xml` } : { rules: [{ userAgent: "*", disallow: "/" }] };
}
