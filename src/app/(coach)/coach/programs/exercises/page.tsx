import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "מאגר תרגילים" };
export default function Page() {
  return <NotBuilt title="מאגר תרגילים" ids="R10, R13, R17" what={["יצירה ועריכה של תרגילים, ארכוב", "חלופות לכל תרגיל", "סרטוני הדגמה ובקרת אישור לפני שהמתאמנות רואות אותם"]} back={{ href: "/coach/programs", label: "לתוכניות" }} />;
}
