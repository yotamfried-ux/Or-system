import { asUser } from "@/server/trainee";
import { sameOrigin } from "@/server/auth";
// One-time download. POST keeps the token out of URLs, logs and caches.
import { z } from "zod";
import { getSession } from "@/lib/session";
import { exportFilename } from "@/server/exports";
import { errorResponse, jsonResponse, rpcError } from "@/server/http";
import { XLSX_MIME } from "@/server/xlsx";

export const dynamic = "force-dynamic";

const body = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

type ClaimExportRow = {
  state?: string;
  file_base64?: string;
  kind: string;
  created_at: string;
  sha256: string;
};

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  if (!sameOrigin(request)) return errorResponse("forbidden", 403);
  const session = await getSession();
  if (!session) return errorResponse("login_required", 401);
  const id = z.uuid().safeParse((await context.params).jobId);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!id.success || !parsed.success) return errorResponse("export_unavailable", 404);
  let data: ClaimExportRow | null = null;
  try {
    const { rows } = await asUser((client) =>
      client.query<{ claim_export_v1: ClaimExportRow | null }>(
        "select public.claim_export_v1($1, $2) as claim_export_v1",
        [id.data, parsed.data.token],
      ),
    );
    data = rows[0]?.claim_export_v1 ?? null;
  } catch (err) {
    return rpcError(err as { code?: string; message?: string });
  }
  if (data?.state !== "downloaded" || !data.file_base64) {
    return jsonResponse({ id: id.data, state: data?.state ?? "unavailable" }, 410);
  }
  const bytes = Buffer.from(data.file_base64, "base64");
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": XLSX_MIME,
      "content-disposition": `attachment; filename="${exportFilename(data.kind, data.created_at)}"`,
      "content-length": String(bytes.length),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-export-sha256": data.sha256,
    },
  });
}
