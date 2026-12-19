import { checkDbHealth } from "@/lib/db/health";
import { errorResponse, jsonResponse } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ready = new URL(request.url).searchParams.get("ready") === "1";
  const releaseSha = process.env.RELEASE_SHA || undefined;
  const identity = releaseSha ? { releaseSha } : {};
  if (!ready) {
    return jsonResponse({ status: "ok", apiVersion: 1, ...identity });
  }
  const result = await checkDbHealth();
  if (!result.ok) {
    return errorResponse("service_unavailable", 503);
  }
  return jsonResponse({ status: "ok", apiVersion: 1, database: "ok", ...identity });
}
