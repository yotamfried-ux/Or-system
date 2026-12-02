import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "הגדרות העסק" };
export default function Page() {
  return <NotBuilt title="הגדרות העסק" ids="B01–B05, LP03–LP05, A02, L06" what={["מסלולים ומחירים בגרסאות", "מדיניות הזמנות: טיוטה, תצוגה מקדימה ופרסום", "עורך דף הנחיתה ופניות", "מדידה ושיתוף נתונים, בקשות פרטיות"]} back={{ href: "/coach", label: "להיום שלי" }} />;
}
