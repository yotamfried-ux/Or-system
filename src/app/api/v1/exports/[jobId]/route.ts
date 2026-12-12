import { z } from "zod";
import { withRequestContext } from "@/lib/cloudsql-client";
import { getSession } from "@/lib/session";
import { errorResponse, jsonResponse, rpcError } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ jobId: string }> }) {
  const session = await getSession();
  if (!session) return errorResponse("login_required", 401);
  const id = z.uuid().safeParse((await context.params).jobId);
  if (!id.success) return errorResponse("export_unavailable", 404);
  try {
    const { rows } = await withRequestContext({ uid: session.userId, role: "authenticated" }, (client) =>
      client.query<{ export_status_v1: Record<string, unknown> | null }>(
        "select public.export_status_v1($1) as export_status_v1",
        [id.data],
      ),
    );
    return jsonResponse(rows[0]?.export_status_v1 ?? {});
  } catch (err) {
    return rpcError(err as { code?: string; message?: string });
  }
}
