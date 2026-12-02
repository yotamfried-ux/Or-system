import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "הודעות" };
export default function Page() {
  return <NotBuilt title="הודעות" ids="R28" what={["רשימת שיחות ושיחה פעילה", "אזכור תרגיל או אימון מתוך התוכנית"]} back={{ href: "/coach", label: "להיום שלי" }} />;
}
