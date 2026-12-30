import "server-only";
import { asUser } from "./trainee";

/** What the other side had saved when this screen was made. The screen asks again and compares (components/shell/live-screen.tsx). */
export const otherSideMark = () => asUser(async (db) => (await db.query<{ mark: string }>("select or_private.other_side_mark() as mark")).rows[0].mark, { readOnly: true });
