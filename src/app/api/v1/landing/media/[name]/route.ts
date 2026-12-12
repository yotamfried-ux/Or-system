import { sitePhoto } from "@/server/gcs";
import { requestDb } from "@/lib/db/server";

// LP06/LP08: serves a landing photo only when the live snapshot references it.
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/.test(name)) return new Response(null, { status: 404 });
  const object = `landing/${name}`;
  const storeDb = await requestDb();
  const { data: page } = await storeDb.rpc("landing_page_v1");
  const photos = ((page as { content?: { photos?: { object: string }[] } } | null)?.content?.photos ?? []).map((p) => p.object);
  if (!photos.includes(object)) return new Response(null, { status: 404 });
  const data=await sitePhoto(object).catch(()=>null);
  if (!data) return new Response(null, { status: 404 });
  return new Response(data, { headers: { "content-type": data.type || "image/jpeg", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
}
