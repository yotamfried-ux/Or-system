import "server-only";
import { asUser } from "@/server/trainee";

export type Declaration = { shared: false } | {
  shared: true; signed_name: string; signed_at: string; expires_on: string; expired: boolean; positive: boolean;
  details: string | null; answers: { text: string; yes: boolean }[];
};

/** The client's latest signed health declaration, for the client's own coach. */
export const clientDeclaration = (relationship: string) => asUser(async (db) => (await db.query<{ data: Declaration | null }>(
  "select or_private.client_declaration($1) data", [relationship])).rows[0].data);

/** Whether the trainee's own declaration is open to the coach. Those signed before the form said so are not. */
export const declarationShared = (id: string) => asUser(async (db) => (await db.query<{ shared: boolean }>(
  "select or_private.declaration_shared($1) shared", [id])).rows[0].shared);
