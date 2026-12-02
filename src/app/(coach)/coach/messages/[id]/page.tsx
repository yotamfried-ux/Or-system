import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "שיחה" };
export default function Page() {
  return <NotBuilt title="שיחה" ids="R28" what={["היסטוריית ההודעות עם המתאמנת", "שליחה עם ניסיון חוזר בטוח ואזכורים"]} back={{ href: "/coach", label: "להיום שלי" }} />;
}
