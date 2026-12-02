import { NotBuilt } from "@/components/ui/not-built";
export const metadata = { title: "הצטרפות" };
export default function Page() {
  return <NotBuilt title="הצטרפות" ids="R02–R06, R09, U15" what={["פרטים, מוטיבציה והעדפות אימון", "הצהרת בריאות עם חתימה", "תקנון המסלול והבהרת אחריות"]} back={{ href: "/login", label: "לכניסה" }} />;
}
