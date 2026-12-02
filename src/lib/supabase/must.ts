// Turns a failed read into a thrown error so the route error boundary shows an
// honest "couldn't load" state instead of silently rendering an empty list.
export class DataError extends Error { constructor(public code: string) { super(`data_unavailable:${code}`); } }

type Res = { data: unknown; error: { code?: string; message?: string } | null };

export function must<R extends Res>(r: R, allowNull: true): R["data"];
export function must<R extends Res>(r: R, allowNull?: false): NonNullable<R["data"]>;
export function must<R extends Res>(r: R, allowNull = false) {
  if (r.error) throw new DataError(r.error.code ?? "unknown");
  if (r.data === null && !allowNull) throw new DataError("empty_result");
  return r.data;
}
