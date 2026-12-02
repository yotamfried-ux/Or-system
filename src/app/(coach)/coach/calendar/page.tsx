import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "לוח שנה" };
export default function Page() {
  return <NotBuilt title="לוח שנה" ids="R27, B02, group sessions" what={["תצוגת יום ושבוע, אישי וקבוצתי", "שיבוץ, הזזה וביטול עם כללי המדיניות", "אימונים קבוצתיים ורישום משתתפות"]} back={{ href: "/coach", label: "להיום שלי" }} />;
}
