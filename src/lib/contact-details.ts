import { validPhone } from "./phone";

export type ContactField = "full_name" | "email" | "phone" | "city";
const length = (text: string) => [...text.trim()].length;

/** The first contact detail the database would refuse, and what to correct in it. */
export function contactProblem(data: Record<ContactField, string>): { field: ContactField; message: string } | null {
  if (!data.full_name.trim()) return { field: "full_name", message: "שדה חובה" };
  if (length(data.full_name) > 200) return { field: "full_name", message: "עד 200 תווים" };
  const email = data.email.trim();
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+[.][^\s@]+$/.test(email))) return { field: "email", message: "כתובת האימייל לא נראית תקינה, למשל name@example.com" };
  if (data.phone.trim() && !validPhone(data.phone.trim())) return { field: "phone", message: "מספר עם ספרות בלבד, למשל 050-1234567" };
  if (length(data.city) > 200) return { field: "city", message: "עד 200 תווים" };
  return null;
}
