/** What to call someone in a greeting. The joining form used to ask for "את / אתה / בשם" in the same field, so an answer
 *  that holds only a form of address carries no name, and the first word of the full name is used. */
const address = new Set(["את", "אתה", "אתם", "בשם", "השם", "שם", "פרטי", "לא", "משנה", "נקבה", "זכר", "בלשון", "לשון", "פנייה", "פניה", "או"]);

export function callName(preferred: string | null | undefined, fullName: string | null | undefined): string {
  const words = (preferred ?? "").split(/[\s,./\\|()+–-]+/).filter((w) => w && !address.has(w));
  const own = words.join(" ");
  if (own && own.length <= 30) return own;
  return (fullName ?? "").trim().split(/\s+/)[0] ?? "";
}
