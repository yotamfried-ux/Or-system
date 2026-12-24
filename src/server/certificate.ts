import "server-only";
import sharp from "sharp";
import { asUser } from "@/server/trainee";
import type { CertificateState } from "@/components/health/certificate";

export const certificateState = (relationship: string) => asUser(async (db) => (await db.query<{ data: CertificateState }>(
  "select or_private.certificate_state($1) data", [relationship])).rows[0].data);

/** The declared type is not trusted: a PDF must start and end like one, a picture must decode. The file is kept as it is. */
export async function readCertificate(file: File): Promise<Buffer | null> {
  if (file.size < 16 || file.size > 10 * 1024 * 1024) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (file.type === "application/pdf") return bytes.subarray(0, 5).toString("latin1") === "%PDF-" && bytes.subarray(-2048).includes("%%EOF") ? bytes : null;
  if (!["image/jpeg", "image/png"].includes(file.type)) return null;
  try {
    // 50 million pixels covers the full-size photos of current phones.
    const picture = sharp(bytes, { limitInputPixels: 50_000_000, failOn: "error" });
    const meta = await picture.metadata();
    if ((meta.pages ?? 1) !== 1 || "image/" + meta.format !== file.type) return null;
    await picture.timeout({ seconds: 8 }).resize(16, 16, { fit: "inside" }).png().toBuffer();
    return bytes;
  } catch { return null; }
}
