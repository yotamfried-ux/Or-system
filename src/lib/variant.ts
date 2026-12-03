import "server-only";
import { cookies } from "next/headers";

/** Review-only design variants (blind comparison). Off unless REVIEW_VARIANTS=on; never in production builds. */
export const variants = ["i2", "a", "b", "c"] as const;
export type Variant = (typeof variants)[number];
// Local review stack, or a deployment explicitly marked as a review deployment (REVIEW_DEPLOYMENT=on, synthetic data only).
export const reviewDeployment = () => process.env.REVIEW_DEPLOYMENT === "on";
export const variantsEnabled = () => process.env.REVIEW_VARIANTS === "on" && (process.env.NODE_ENV !== "production" || reviewDeployment());

export async function variant(): Promise<Variant> {
  if (!variantsEnabled()) return "i2";
  const v = (await cookies()).get("or_v")?.value;
  return (variants as readonly string[]).includes(v ?? "") ? (v as Variant) : "i2";
}
