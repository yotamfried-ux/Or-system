import { pool } from "@/lib/cloudsql-client";
import { errorResponse, jsonResponse } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ready = new URL(request.url).searchParams.get("ready") === "1";
  const releaseSha = process.env.RELEASE_SHA || undefined;
  const identity = releaseSha ? { releaseSha } : {};
  if (!ready) {
    return jsonResponse({ status: "ok", apiVersion: 1, ...identity });
  }
  try {
    await pool.query("select 1");
    return jsonResponse({ status: "ok", apiVersion: 1, database: "ok", ...identity });
  } catch {
    return errorResponse("service_unavailable", 503);
  }
}
