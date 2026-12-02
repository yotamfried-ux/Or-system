import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "הודעות עם אור" };
export default function Page() {
  return <NotBuilt title="הודעות עם אור" ids="R28" what={["שיחה אחת עם אור", "אזכור תרגיל מהתוכנית"]} back={{ href: "/app", label: "לדף הבית" }} />;
}
