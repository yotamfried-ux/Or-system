import { requireService } from "@/lib/session";
import { asUser } from "@/server/trainee";
import { myGroups } from "@/server/groups";
import { BackArrow } from "@/components/ui/back-arrow";
import { GroupList } from "@/components/groups/group-list";

export const metadata = { title: "אימונים קבוצתיים" };

export default async function Groups() {
  await requireService();
  const items = await asUser(myGroups, { readOnly: true });
  return <div className="stack grp-page">
    <header className="page-head"><h1 className="grp-title"><BackArrow parent="/app" /><span id="grp-t" tabIndex={-1}>אימונים קבוצתיים</span></h1></header>
    <GroupList items={items} />
  </div>;
}
