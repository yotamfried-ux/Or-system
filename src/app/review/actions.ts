"use server";
import { redirect } from "next/navigation";
import { requestDb } from "@/lib/db/server";
import { requestIdentity } from "@/server/auth";
import { reviewTools } from "@/lib/review";

// Synthetic demo accounts created by scripts/review-seed.mjs (REVIEW_DEMO_PASSWORD set at seed time).
const demo = { coach: ["or@review.or.test", "/coach"], trainee: ["noa@review.or.test", "/app"], newbie: ["new@review.or.test", "/onboarding"] } as const;

/** One-click login into a synthetic demo account. Only on the local stack or a deployment marked REVIEW_DEPLOYMENT=on. */
export async function viewAsVisitor() {
  if (!reviewTools()) redirect("/");
  const { auth } = await requestIdentity();
  await auth.signOut("coach");
  await auth.signOut("trainee");
  redirect("/");
}

export async function demoLogin(role: keyof typeof demo) {
  if (!reviewTools()) redirect("/");
  const password = process.env.REVIEW_DEMO_PASSWORD;
  if (!password || !(role in demo)) redirect("/review?error=demo");
  const [email, next] = demo[role];
  const storeDb = await requestDb();
  const { error } = await storeDb.auth.signInWithPassword({ email, password });
  if (error) redirect("/review?error=demo");
  redirect(next);
}
