type Problem = { field: string; text: string };

/** The first field of the landing page form that the database would refuse. */
export function landingProblem(form: FormData): Problem | null {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  for (const [name, value] of form) {
    if (typeof value === "string" && /[<>]/.test(value)) return { field: name, text: "אי אפשר להשתמש בסימנים < ו־>" };
  }
  if (!text("hero.title")) return { field: "hero.title", text: "צריך כותרת ראשית" };
  const shapes: [string, RegExp, string][] = [
    ["contact.phone", /^\+?[0-9 -]{7,20}$/, "מספר עם ספרות בלבד, למשל 050-1234567"],
    ["contact.email", /^[^\s@]+@[^\s@]+[.][^\s@]+$/, "כתובת האימייל לא נראית תקינה"],
    ["contact.instagram", /^[A-Za-z0-9._]{1,30}$/, "שם המשתמש בלבד, באנגלית ובלי @"],
  ];
  for (const [field, shape, message] of shapes) if (text(field) && !shape.test(text(field))) return { field, text: message };
  const ranks = new Set<string>();
  for (const key of ["about", "services", "plans", "gallery"]) {
    const field = "order." + key, rank = text(field);
    if (rank === "0") continue;
    if (!/^[1-4]$/.test(rank) || ranks.has(rank)) return { field, text: "המספר הזה כבר נבחר לחלק אחר" };
    ranks.add(rank);
  }
  const codes = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const field = "plan" + i, code = text(field);
    if (!code) { if (text("note" + i) || form.has("price" + i)) return { field, text: "צריך קוד מסלול, או לנקות את ההערה ואת אישור המחיר" }; continue; }
    if (!/^[a-z][a-z0-9_-]{1,63}$/.test(code)) return { field, text: "קוד כמו שהוא מופיע בקטלוג, באותיות קטנות באנגלית" };
    if (codes.has(code)) return { field, text: "הקוד הזה כבר מופיע במסלול אחר" };
    codes.add(code);
  }
  let gap = false;
  for (let i = 0; i < 6; i++) {
    const object = text("object" + i);
    if (!object) { if (text("alt" + i)) return { field: "object" + i, text: "יש תיאור בלי תמונה" }; if (i >= 2) gap = true; continue; }
    if (!/^landing\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/.test(object)) return { field: "object" + i, text: "המזהה שהתקבל אחרי ההעלאה, בצורה landing/…" };
    if (gap) return { field: "object" + i, text: "ממלאים את הגלריה לפי הסדר, בלי מקום ריק לפני התמונה הזו" };
    if (!text("alt" + i)) return { field: "alt" + i, text: "צריך תיאור קצר של התמונה" };
  }
  return null;
}
