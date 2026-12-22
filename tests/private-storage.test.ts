import { afterEach, expect, it, vi } from "vitest";
import { privateUrl, putObject } from "../src/server/gcs";

vi.mock("server-only", () => ({}));
const receipt = vi.fn();
vi.mock("@/lib/cloudsql-client", () => ({
  withRequestContext: (_ctx: unknown, run: (db: {query: typeof receipt}) => unknown) => run({query: receipt}),
}));

const name = "aaaaaaaa-aaaa-4aaa-baaa-aaaaaaaaaaaa";
const bucket = "synthetic-private";
const bytes = new Uint8Array([0, 255, 13, 10, 128, 0]);
const file = new File([bytes], "ignored.png", {type: "image/png"});

function uploadResponse(cacheControl?: string, overrides: Record<string,unknown> = {}) {
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({access_token: "synthetic"}))
    .mockResolvedValueOnce(Response.json({bucket, name, size: String(file.size), cacheControl, contentType:file.type, generation:"1", crc32c:"K5x8tQ==", ...overrides}));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  receipt.mockClear();
});

it.each([
  ["or-progress-photos", "GCS_PROGRESS_BUCKET"],
  ["or-technique-videos", "GCS_TECHNIQUE_BUCKET"],
  ["or-medical-documents", "GCS_MEDICAL_BUCKET"],
])("Q09 stores %s with cache restrictions at creation", async (logical, env) => {
  vi.stubEnv(env, bucket);
  const calls = uploadResponse("private, no-store");
  await putObject(logical, name, file);
  const [url, init] = calls.mock.calls[1];
  const params = new URL(String(url)).searchParams;
  expect(params.get("ifGenerationMatch")).toBe("0");
  expect(params.get("uploadType")).toBe("multipart");
  const type = new Headers(init?.headers).get("content-type");
  expect(type).toMatch(/^multipart\/related; boundary=/);
  const boundary = type!.split("boundary=")[1];
  const body = Buffer.from(await new Response(init?.body).arrayBuffer());
  const [start, meta, media, end] = body.toString("latin1").split("--" + boundary);
  expect(start).toBe("");
  expect(JSON.parse(meta.split("\r\n\r\n")[1])).toMatchObject({name, cacheControl: "private, no-store", contentType:file.type, crc32c:"K5x8tQ=="});
  expect(media).toBe("\r\nContent-Type: image/png\r\n\r\n" + Buffer.from(bytes).toString("latin1") + "\r\n");
  expect(end).toBe("--\r\n");
  expect(receipt).toHaveBeenCalledOnce();
});

it.each([undefined, "public, max-age=3600"])("Q09 rejects unconfirmed cache metadata (%s)", async policy => {
  vi.stubEnv("GCS_PROGRESS_BUCKET", bucket);
  uploadResponse(policy);
  await expect(putObject("or-progress-photos", name, file)).rejects.toThrow("invalid_receipt");
  expect(receipt).not.toHaveBeenCalled();
});

it.each([{generation:""}, {generation:undefined}, {contentType:"text/plain"}, {crc32c:"AAAAAA=="}])(
  "rejects inconsistent private object receipts %j before registering them",async override=>{
    vi.stubEnv("GCS_PROGRESS_BUCKET",bucket);
    uploadResponse("private, no-store",override);
    await expect(putObject("or-progress-photos",name,file)).rejects.toThrow("invalid_receipt");
    expect(receipt).not.toHaveBeenCalled();
  },
);

it("keeps public landing assets on the media upload path", async () => {
  vi.stubEnv("GCS_SITE_BUCKET", bucket);
  const calls = uploadResponse();
  await putObject("landing-media", name, file);
  expect(new URL(String(calls.mock.calls[1][0])).searchParams.get("uploadType")).toBe("media");
  expect(calls.mock.calls[1][1]?.body).toBe(file);
  expect(receipt).not.toHaveBeenCalled();
});

it("Q09 binds the signed GET to the requested object for 60 seconds", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  vi.stubEnv("GCS_PROGRESS_BUCKET", bucket);
  const calls = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response("signer@example.test"))
    .mockResolvedValueOnce(Response.json({access_token: "synthetic"}))
    .mockResolvedValueOnce(Response.json({signedBlob: "synthetic"}));
  vi.stubGlobal("fetch", calls);
  const link = new URL(await privateUrl("or-progress-photos", name));
  const expiry = Date.now() / 1000 + 60;
  expect(link.pathname).toBe("/" + bucket + "/" + name);
  expect(link.searchParams.get("Expires")).toBe(String(expiry));
  const {payload} = JSON.parse(String(calls.mock.calls[2][1]?.body));
  expect(Buffer.from(payload, "base64").toString()).toBe("GET\n\n\n" + expiry + "\n" + link.pathname);
});
