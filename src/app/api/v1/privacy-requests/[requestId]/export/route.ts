import { asUser } from "@/server/trainee";
import { sameOrigin } from "@/server/auth";
// E04/L06: the requester generates their approved access/export file; download
// uses the shared one-time route POST /api/v1/exports/:id/download.
import { z } from "zod";
import { withRequestContext } from "@/lib/cloudsql-client";
import { getSession } from "@/lib/session";
import { generateExport, pgServiceRpc } from "@/server/exports";
import { errorResponse, jsonResponse, rpcError } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({ id: z.uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ requestId: string }> }) {
  if (!sameOrigin(request)) return errorResponse("forbidden", 403);
  const session = await getSession();
  if (!session) return errorResponse("login_required", 401);
  const requestId = z.uuid().safeParse((await context.params).requestId);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!requestId.success || !parsed.success) return errorResponse("privacy_request_unavailable", 404);
  let requested: { state?: string } | null = null;
  try {
    const { rows } = await asUser((client) =>
        client.query<{ request_subject_export_v1: { state?: string } | null }>(
          "select public.request_subject_export_v1($1,$2) as request_subject_export_v1",
          [parsed.data.id, requestId.data],
        ),
    );
    requested = rows[0]?.request_subject_export_v1 ?? null;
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
  return jsonResponse({ id: parsed.data.id, state: "ready", rowCount: generated.rowCount,
    downloadToken: generated.downloadToken, expiresAt: generated.expiresAt }, 201);
}
