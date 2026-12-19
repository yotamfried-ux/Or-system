import { checkDbHealth } from "@/lib/db/health";
import { jsonResponse } from "@/server/http";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};

export async function GET() {
  const result = await checkDbHealth();
  if (!result.ok) {
    return jsonResponse({ status: "degraded", db: "down" }, 503);
  }
  return jsonResponse({ status: "ok", db: "ok", time: result.time }, 200);
}

export async function HEAD() {
  const result = await checkDbHealth();
  return new Response(null, {
    status: result.ok ? 200 : 503,
    headers: NO_STORE_HEADERS,
  });
}
