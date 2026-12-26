import "server-only";
import type { PoolClient } from "pg";
import type { GroupItem } from "@/lib/groups";

/** The group workouts that are open to me, and those I am in or wait for. For anyone without a group membership: nothing. */
export async function myGroups(db: PoolClient): Promise<GroupItem[]> {
  return (await db.query<{ g: GroupItem[] }>("select or_private.my_group_sessions() g")).rows[0].g;
}
