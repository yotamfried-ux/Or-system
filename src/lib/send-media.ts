export const PHOTO_LIMIT = 10, VIDEO_LIMIT = 24;

export const isHeic = (file: { name: string; type: string }) => /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);
export const heicHelp = "התמונה שמורה בפורמט HEIC, והדפדפן הזה לא יודע לפתוח אותו. באייפון: הגדרות, מצלמה, פורמטים, ״התאימות הגבוהה ביותר״, ואז לצלם שוב. אפשר גם לצלם את המסך כשהתמונה פתוחה, ולהעלות את צילום המסך.";

/** An iPhone's HEIC picture as JPEG, where the browser can open it. null where it cannot. Other files are returned as they are. */
export async function readable(file: File): Promise<File | null> {
  if (!isHeic(file)) return file;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, 3000 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
    return jpeg && new File([jpeg], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return null; }
}

export const tooLarge = (size: number, video = false) => {
  const limit = video ? VIDEO_LIMIT : PHOTO_LIMIT;
  return size > limit * 1024 * 1024 ? `הקובץ גדול מדי (${Math.ceil(size / 1024 / 1024)} מ״ב). אפשר להעלות עד ${limit} מ״ב.${video ? " כדאי לקצר את הסרטון לסט אחד ולנסות שוב." : ""}` : null;
};

export const lostUpload = "החיבור נותק. בדקו אם הקובץ נשמר לפני העלאה נוספת.";

/** Why an upload was refused, and what to do about it. */
export async function refusedUpload(response: Response): Promise<string> {
  const reason = (await response.json().catch(() => null) as { error?: string } | null)?.error;
  if (reason === "notice_acknowledgement_required") return "קודם צריך לאשר את הודעת הפרטיות. רעננו את העמוד כדי לראות אותה.";
  if (reason === "service_entitlement_required") return "ההעלאה תיפתח אחרי שאור תפעיל את המסלול.";
  if (reason === "weekly_video_limit") return "כבר נשלחו כל הסרטונים של השבוע. אפשר לשלוח שוב בשבוע הבא.";
  if (response.status === 429) return "הועלו הרבה קבצים בזמן קצר. נסו שוב בעוד כמה דקות.";
  if (response.status === 409) return "העלאה קודמת של אותה תמונה עוד לא הסתיימה. נסו שוב בעוד כמה דקות.";
  if (response.status === 400 || response.status === 413) return "הקובץ לא נפתח. יש לבדוק את סוג הקובץ: תמונה בפורמט JPEG, PNG או WebP, או סרטון MP4, MOV או WebM.";
  if (response.status === 401) return "החיבור לחשבון הסתיים. צריך להיכנס שוב.";
  return "ההעלאה לא הושלמה. הקובץ עדיין כאן, אפשר ללחוץ שוב על העלאה.";
}
