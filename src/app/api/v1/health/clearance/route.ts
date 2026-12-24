import { z } from "zod";
import { getSession } from "@/lib/session";
import { sameOrigin } from "@/server/auth";
import { asUser } from "@/server/trainee";
import { readCertificate } from "@/server/certificate";

const fields = z.object({ id: z.uuid(), issued: z.iso.date() });
const answer = (status: number, reason?: string) => Response.json(reason ? { reason } : {}, { status, headers: { "cache-control": "private, no-store" } });

/** A trainee attaches a medical certificate to the signed declaration. The same id sent twice is stored once. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return answer(403);
  const session = await getSession();
  if (!session) return answer(401);
  if (session.role !== "trainee" || !session.relationshipId) return answer(403);
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || size > 11 * 1024 * 1024) return answer(413, "file");
  const form = await request.formData().catch(() => null);
  const input = form && fields.safeParse({ id: form.get("id"), issued: form.get("issued") });
  const file = form?.get("file");
  if (!input?.success) return answer(400, "date");
  const bytes = file instanceof File ? await readCertificate(file) : null;
  if (!bytes) return answer(400, "file");
  try {
    await asUser((db) => db.query("select or_private.attach_certificate($1,$2,$3,$4,$5)",
      [session.relationshipId, input.data.id, input.data.issued, (file as File).type, bytes]));
    return answer(201);
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    if (message === "certificate_date") return answer(400, "date");
    if (message === "certificate_limit") return answer(409, "limit");
    if (message === "certificate_not_needed") return answer(409, "changed");
    return answer(code === "42501" ? 403 : code === "22023" ? 400 : 503);
  }
}
