import { asUser } from "@/server/trainee";
import { sameOrigin } from "@/server/auth";
// B13–B15: owner-only private export. Authorization, scope validation, step-up,
// rate/concurrency limits and audit are enforced in the database; generation is
// server-side and the file is stored only until its one-time download.
import { z } from "zod";
import { withRequestContext } from "@/lib/cloudsql-client";
import { getSession } from "@/lib/session";
import { generateExport, pgServiceRpc } from "@/server/exports";
import { errorResponse, jsonResponse, rpcError } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({
  id: z.uuid(),
  kind: z.enum(["customers", "financial"]),
  filters: z.record(z.string().max(40), z.union([z.string().max(100), z.number().int()])).default({}),
  columns: z.array(z.string().regex(/^[a-z_]{1,40}$/)).min(1).max(20),
}).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return errorResponse("forbidden", 403);
  const session = await getSession();
  if (!session) return errorResponse("login_required", 401);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse("invalid_export_scope", 400);

  let requested: { state?: string } | null = null;
  try {
    const { rows } = await asUser((client) =>
        client.query<{ request_export_v1: { state?: string } | null }>(
          "select public.request_export_v1($1,$2,$3,$4) as request_export_v1",
          [parsed.data.id, parsed.data.kind, JSON.stringify(parsed.data.filters), parsed.data.columns],
        ),
    );
    requested = rows[0]?.request_export_v1 ?? null;
  } catch (err) {
    return rpcError(err as { code?: string; message?: string });
  }
  if (requested?.state !== "generating") return jsonResponse({ id: parsed.data.id, state: requested?.state });

  // nosemgrep -- reviewed: runs only after the user-context request_*export_v1 call created or re-confirmed this job for the caller (MOM-SEC-S2).
  const generated = await withRequestContext(
    { uid: null, role: "service_role" },
    (client) => generateExport(pgServiceRpc(client), parsed.data.id),
  );
  if (!generated.ok) return errorResponse(generated.code, generated.status);
  return jsonResponse({
    id: parsed.data.id, state: "ready", rowCount: generated.rowCount,
    downloadToken: generated.downloadToken, expiresAt: generated.expiresAt,
  }, 201);
}
