import { getSession } from "@/lib/session";
import { isUuid } from "@/lib/uuid";
import { asUser } from "@/server/trainee";

const headers = { "cache-control": "private, no-store" };

/** The attached certificate, for its trainee and for the trainee's own coach (or_private.certificate_file decides). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getSession()) return new Response(null, { status: 401, headers });
  const { id } = await params;
  if (!isUuid(id)) return new Response(null, { status: 404, headers });
  const found = await asUser(async (db) => (await db.query<{ content_type: string; file: Buffer }>(
    "select * from or_private.certificate_file($1)", [id])).rows[0]).catch(() => null);
  if (found === null) return new Response(null, { status: 503, headers });
  if (!found) return new Response(null, { status: 404, headers });
  const pdf = found.content_type === "application/pdf";
  // A PDF is downloaded, so nothing in it runs on this site. A picture opens in the browser.
  return new Response(new Uint8Array(found.file), { headers: { ...headers, "content-type": found.content_type,
    "content-disposition": pdf ? 'attachment; filename="medical-certificate.pdf"' : "inline",
    "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}
