import { z } from "zod";
import { getSession } from "@/lib/session";
import { privateUrl } from "@/server/gcs";
import { asUser } from "@/server/trainee";

const headers = { "cache-control": "private, no-store" };

/** The certificate itself, for the coach who reviews it (or_private.certificate_file decides). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response(null, { status: 401, headers });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 400, headers });
  try {
    const file = await asUser(async (db) => (await db.query<{ bucket_id: string; object_name: string }>("select * from or_private.certificate_file($1)", [id.data])).rows[0]);
    if (!file) return new Response(null, { status: 404, headers });
    return new Response(null, { status: 303, headers: { ...headers, location: await privateUrl(file.bucket_id, file.object_name) } });
  } catch (error) {
    const code = (error as { code?: string }).code;
    return new Response(null, { status: code === "42501" ? 403 : code === "PT429" ? 429 : 503, headers });
  }
}
