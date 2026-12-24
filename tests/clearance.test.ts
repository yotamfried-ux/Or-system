import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import sharp from "sharp";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ query: vi.fn(), getSession: vi.fn(), sameOrigin: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/server/auth", () => ({ sameOrigin: mocks.sameOrigin }));
vi.mock("@/server/trainee", () => ({ asUser: (run: (db: { query: typeof mocks.query }) => unknown) => run({ query: mocks.query }) }));
import { readCertificate } from "@/server/certificate";
import { POST } from "@/app/api/v1/health/clearance/route";
import { GET } from "@/app/api/v1/health/clearance/[id]/route";

const picture = async () => new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#eeeeee" } }).png().toBuffer());
const pdf = new TextEncoder().encode("%PDF-1.4\nsynthetic document\n%%EOF\n");
async function request(fields: Record<string, string> = {}, file?: File) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ id: randomUUID(), issued: "2026-12-10", ...fields })) form.set(k, v);
  form.set("file", file ?? new File([await picture()], "synthetic.png", { type: "image/png" }));
  const req = new Request("http://127.0.0.1/api/v1/health/clearance", { method: "POST", body: form });
  req.headers.set("content-length", String((await req.clone().arrayBuffer()).byteLength));
  return req;
}
const reason = async (r: Response) => [r.status, (await r.json()).reason];
beforeEach(() => {
  mocks.getSession.mockResolvedValue({ role: "trainee", relationshipId: randomUUID() });
  mocks.sameOrigin.mockReturnValue(true);
  mocks.query.mockResolvedValue({ rows: [] });
});
afterEach(() => vi.resetAllMocks());

it("accepts a readable picture or PDF and refuses anything that only claims to be one", async () => {
  const bytes = await picture();
  expect(await readCertificate(new File([bytes], "a.png", { type: "image/png" }))).toEqual(Buffer.from(bytes));
  expect(await readCertificate(new File([pdf], "a.pdf", { type: "application/pdf" }))).toEqual(Buffer.from(pdf));
  expect(await readCertificate(new File([bytes.slice(0, 18)], "a.png", { type: "image/png" }))).toBeNull();
  expect(await readCertificate(new File([bytes], "a.jpeg", { type: "image/jpeg" }))).toBeNull();
  expect(await readCertificate(new File([bytes], "a.pdf", { type: "application/pdf" }))).toBeNull();
  expect(await readCertificate(new File(["<script>alert(1)</script>"], "a.html", { type: "text/html" }))).toBeNull();
});
it("stops foreign origins, visitors and the coach before reading the file", async () => {
  mocks.sameOrigin.mockReturnValueOnce(false);
  expect((await POST(await request())).status).toBe(403);
  mocks.getSession.mockResolvedValueOnce(null);
  expect((await POST(await request())).status).toBe(401);
  mocks.getSession.mockResolvedValueOnce({ role: "coach" });
  expect((await POST(await request())).status).toBe(403);
  expect(mocks.query).not.toHaveBeenCalled();
});
it("says what to correct", async () => {
  expect(await reason(await POST(await request({ issued: "" })))).toEqual([400, "date"]);
  expect(await reason(await POST(await request({}, new File(["not a picture, really"], "a.png", { type: "image/png" }))))).toEqual([400, "file"]);
  for (const [message, code, status, why] of [["certificate_date", "22023", 400, "date"], ["certificate_limit", "PT409", 409, "limit"], ["certificate_not_needed", "PT409", 409, "changed"]] as const) {
    mocks.query.mockRejectedValueOnce(Object.assign(new Error(message), { code }));
    expect(await reason(await POST(await request()))).toEqual([status, why]);
  }
  mocks.query.mockRejectedValueOnce(new Error("lost"));
  expect((await POST(await request())).status).toBe(503);
});
it("stores the bytes under the id of the draft", async () => {
  const id = randomUUID();
  expect((await POST(await request({ id }, new File([pdf], "a.pdf", { type: "application/pdf" })))).status).toBe(201);
  expect(mocks.query.mock.calls[0][1].slice(1)).toEqual([id, "2026-12-10", "application/pdf", Buffer.from(pdf)]);
});
it("serves a certificate privately, and a PDF only as a download", async () => {
  const get = (id: string) => GET(new Request("http://127.0.0.1/"), { params: Promise.resolve({ id }) });
  expect((await get("x")).status).toBe(404);
  expect((await get(randomUUID())).status).toBe(404);
  mocks.query.mockResolvedValueOnce({ rows: [{ content_type: "application/pdf", file: Buffer.from(pdf) }] });
  const res = await get(randomUUID());
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(res.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(res.headers.get("content-security-policy")).toContain("sandbox");
  mocks.query.mockRejectedValueOnce(new Error("lost"));
  expect((await get(randomUUID())).status).toBe(503);
});
