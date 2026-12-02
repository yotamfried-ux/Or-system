import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "דוחות העסק" };
export default function Page() {
  return <NotBuilt title="דוחות העסק" ids="B06–B08, B10, B13–B15" what={["פעילות ומסגרות לפי תקופה", "כספים: תקבולים, החזרים ויתרות — בלי הכנסות מומצאות", "ייצוא לאקסל עם אימות נוסף"]} back={{ href: "/coach", label: "להיום שלי" }} />;
}
