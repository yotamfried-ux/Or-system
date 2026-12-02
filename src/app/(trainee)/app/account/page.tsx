import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "החשבון שלי" };
export default function Page() {
  return <NotBuilt title="החשבון שלי" ids="R07–R09, L05–L07, A02" what={["המסלול, התנאים והיתרות", "הצהרת בריאות וחידוש", "פרטיות, הסכמות ובקשות עיון/מחיקה"]} back={{ href: "/app", label: "לדף הבית" }} />;
}
