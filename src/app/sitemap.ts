import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.LANDING_INDEXING !== "on") return [];
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
  return ["", "/privacy", "/terms", "/accessibility"].map((p) => ({ url: `${base}${p}` }));
}
