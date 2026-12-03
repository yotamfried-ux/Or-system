"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { reviewDeployment } from "@/lib/variant";

// Synthetic demo accounts created by scripts/review-seed.mjs (REVIEW_DEMO_PASSWORD set at seed time).
const demo = { coach: ["or@review.or.test", "/coach"], trainee: ["noa@review.or.test", "/app"], newbie: ["new@review.or.test", "/onboarding"] } as const;

/** One-click login into a synthetic demo account. Only on the local stack or a deployment marked REVIEW_DEPLOYMENT=on. */
export async function viewAsVisitor() {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) redirect("/");
  await (await supabaseServer()).auth.signOut();
  redirect("/");
}

export async function demoLogin(role: keyof typeof demo) {
  if (!(reviewDeployment() || process.env.NODE_ENV !== "production")) redirect("/");
  const password = process.env.REVIEW_DEMO_PASSWORD;
  if (!password || !(role in demo)) redirect("/review?error=demo");
  const [email, next] = demo[role];
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/review?error=demo");
  redirect(next);
}
