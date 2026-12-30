import { signOutAction } from "@/app/(auth)/actions";
import { Places } from "@/components/shell/coach-menu";
export const metadata = { title: "תפריט" };
/** The menu as a page of its own, for a tap before the page is alive. */
export default function Menu() {
  return (
    <div className="stack" style={{ gap: 20 }}>
      <header className="page-head"><div><h1>תפריט</h1></div></header>
      <Places signOut={signOutAction} />
    </div>
  );
}
