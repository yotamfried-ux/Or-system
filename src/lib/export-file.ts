/** Prepares an Excel file on the server and hands it to the browser. One press; every refusal comes back in words. */
export type ExportRequest = { kind: "customers" | "business"; filters: Record<string, string | number>; columns: string[] };
export type ExportResult = { ok: true; rows: number; files: number } | { ok: false; text: string };

const failed = "הקובץ לא ירד. בודקים את החיבור ומנסים שוב.";
const TEXT: Record<string, string> = {
  owner_required: "הייצוא זמין רק לבעלת העסק.", rate_limited: "ירדו הרבה קבצים בזמן קצר. אפשר לנסות שוב בעוד כמה דקות.",
  export_in_progress: "קובץ אחר עוד בהכנה. אפשר לנסות שוב בעוד רגע.", export_too_large: "יש יותר מדי שורות לקובץ אחד. אפשר לבחור תקופה קצרה יותר.",
  login_required: "ההתחברות פגה. צריך להתחבר שוב.", stale_preview: "הנתונים השתנו בזמן ההכנה. אפשר לנסות שוב.", invalid_part: "הרשימה התקצרה בזמן ההורדה. אפשר לנסות שוב.",
};
class Refused extends Error { constructor(readonly code: string) { super(code); } }
async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Refused((await r.json().catch(() => null))?.error?.code ?? "failed");
  return r;
}

async function onePart(request: ExportRequest) {
  const payload = { id: crypto.randomUUID(), ...request };
  const look = await (await post("/api/v1/exports", { ...payload, preview: true })).json();
  const made = await (await post("/api/v1/exports", { ...payload, preview: look.preview })).json();
  if (!made.downloadToken) throw new Refused("failed");
  const file = await post(`/api/v1/exports/${payload.id}/download`, { token: made.downloadToken });
  const url = URL.createObjectURL(await file.blob()), a = document.createElement("a");
  a.href = url;
  a.download = /filename="([^"]+)"/.exec(file.headers.get("content-disposition") ?? "")?.[1] ?? `${request.kind}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { rows: Number(look.rowCount) || 0, parts: Number(look.parts) || 1 };
}

export async function downloadExport(request: ExportRequest): Promise<ExportResult> {
  try {
    let rows = 0, parts = 1;
    for (let part = 1; part <= parts; part++) {
      const next = request.kind === "customers" ? { ...request, filters: { ...request.filters, part } } : request;
      // Something was recorded between the count and the file: count again, once.
      const done = await onePart(next).catch((e) => { if (e instanceof Refused && e.code === "stale_preview") return onePart(next); throw e; });
      rows += done.rows; parts = done.parts;
    }
    return { ok: true, rows, files: parts };
  } catch (e) { return { ok: false, text: e instanceof Refused ? TEXT[e.code] ?? "הכנת הקובץ נכשלה. אפשר לנסות שוב." : failed }; }
}
