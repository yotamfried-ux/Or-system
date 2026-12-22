import {load,offersOnline} from "./(public)/site";
import {appOrigin} from "@/server/app-origin";
import type { MetadataRoute } from "next";

export const dynamic="force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (process.env.LANDING_INDEXING !== "on" || process.env.REVIEW_DEPLOYMENT==="on") return [];
  const page=await load().catch(()=>null);
  if(!page?.published) return [];
  const base = appOrigin() ?? "http://127.0.0.1:3000";
  return (offersOnline(page)?["","/online"]:[""]).map((p) => ({ url: `${base}${p}` }));
}
