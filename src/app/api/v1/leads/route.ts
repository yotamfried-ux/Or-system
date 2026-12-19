import { createHmac } from "node:crypto";
import { z } from "zod";
import { serviceDb } from "@/lib/db/service";
import { checkRateLimit, clientKeyFromHeaders, rateLimitResponse } from "@/lib/security/rate-limit";
import { clientAddress, errorResponse, jsonResponse } from "@/server/http";

const LEADS_LIMIT = { limit: 10, windowMs: 60_000 };

// LP05 narrow public intake. Validates, drops honeypot submissions, derives a
// keyed hash of the client address (no raw IP stored) and calls the
// service-only RPC, which is idempotent per lead id and rate limited per source.
const Lead = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  contactKind: z.enum(["phone", "email"]),
  contact: z.string().trim().min(5).max(254),
  planCode: z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/).optional().or(z.literal("")),
  message: z.string().max(1000).optional(),
  noticeVersion: z.number().int().positive(),
  website: z.string().max(0).optional(), // honeypot: must stay empty
}).strict().superRefine((v, ctx) => {
  const ok = v.contactKind === "phone" ? /^\+?[0-9 -]{7,20}$/.test(v.contact) : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.contact);
  if (!ok) ctx.addIssue({ code: "custom", path: ["contact"], message: "invalid_contact" });
});

export async function POST(request: Request) {
  const rl = checkRateLimit("api:v1:leads", clientKeyFromHeaders(request.headers), LEADS_LIMIT);
  if (!rl.allowed) return rateLimitResponse(rl);
  // Personal-data collection stays off until Or and legal approve the privacy notice (LEADS_ENABLED=on).
  if (process.env.LEADS_ENABLED !== "on") return errorResponse("collection_disabled", 404);
  const secret = process.env.LEAD_HASH_SECRET;
  if (!secret) return errorResponse("unavailable", 503);
  let body: unknown;
  try { body = await request.json(); } catch { return errorResponse("invalid_lead", 400); }
  const parsed = Lead.safeParse(body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return jsonResponse({ error: { code: "invalid_lead", field: typeof field === "string" ? field : undefined } }, 400);
  }
  const v = parsed.data;
  const address = clientAddress(request.headers);
  const sourceHash = createHmac("sha256", secret).update(address).digest("hex");
  // nosemgrep -- reviewed: service-only intake RPC with validated input, idempotent per lead id and rate limited per source (MOM-SEC-S2).
  const { data, error } = await serviceDb().rpc("submit_lead_v1", {
    p_lead_id: v.id, p_name: v.name, p_contact_kind: v.contactKind, p_contact: v.contact,
    p_plan_code: v.planCode || null, p_message: v.message?.trim() || null, p_notice_version: v.noticeVersion, p_source_hash: sourceHash,
  } as never);
  if (error) {
    if (error.code === "PT429") return errorResponse("rate_limited", 429);
    if (error.message === "landing_unpublished") return errorResponse("unavailable", 404);
    if (error.code === "23505") return errorResponse("lead_request_conflict", 409);
    if (error.code === "22023") return errorResponse("invalid_lead", 400);
    return errorResponse("unavailable", 503);
  }
  const receipt = data as { id: string; received_at: string };
  return jsonResponse({ id: receipt.id, receivedAt: receipt.received_at }, 201);
}
