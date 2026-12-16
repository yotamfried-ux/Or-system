import { requestDb } from "@/lib/db/server";
import { formatShortDate } from "@/lib/dates";
import { GalleryCompare, type GalleryPhoto, type GalleryVideo } from "./gallery-compare";

export async function Gallery({ id, owner = false }: { id: string; owner?: boolean }) {
  const db = await requestDb();
  const { data, error } = await db
    .from("private_media")
    .select("id, kind, photo_angle, photo_month, uploaded_at, share_with_coach")
    .eq("relationship_id", id)
    .eq("state", "ready")
    .in("kind", ["progress_photo", "technique_video"])
    .order("uploaded_at", { ascending: false });

  if (error) return <p role="alert">לא ניתן לטעון את הקבצים.</p>;

  const photos: GalleryPhoto[] = [];
  const videos: GalleryVideo[] = [];

  for (const m of data ?? []) {
    const date = formatShortDate(m.uploaded_at!);
    if (m.kind === "progress_photo" && (m.photo_angle === "front" || m.photo_angle === "side" || m.photo_angle === "back")) {
      const month = m.photo_month ?? (m.uploaded_at ? m.uploaded_at.slice(0, 7) + "-01" : "unknown");
      photos.push({ id: m.id, month, angle: m.photo_angle, date, shared: Boolean(m.share_with_coach) });
    } else if (m.kind === "technique_video") {
      videos.push({ id: m.id, date, shared: Boolean(m.share_with_coach) });
    }
  }

  return <GalleryCompare photos={photos} videos={videos} owner={owner} />;
}
