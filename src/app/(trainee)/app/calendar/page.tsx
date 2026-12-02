import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "לוח שנה" };
export default function Page() {
  return <NotBuilt title="לוח שנה" ids="R27, B02" what={["האימונים שלך לפי שבוע", "הזזה וביטול לפי מדיניות הסטודיו"]} back={{ href: "/app", label: "לדף הבית" }} />;
}
