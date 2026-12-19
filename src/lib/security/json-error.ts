/**
 * Builds a minimal JSON error response without leaking stack traces,
 * database internals, or raw exception messages.
 */
export function jsonError(code: string, status: number): Response {
  const safeCode = /^[a-z][a-z0-9_]{0,63}$/.test(code) ? code : "request_failed";
  return Response.json(
    { error: safeCode },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

/**
 * Reads a request body as UTF-8 text while enforcing a strict maximum byte limit
 * even when Content-Length is omitted (e.g., chunked transfer encoding).
 * Returns `null` when the body exceeds `maxBytes`.
 */
export async function readTextWithLimit(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  const headerLen = request.headers.get("content-length");
  if (headerLen !== null) {
    const parsed = Number(headerLen);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxBytes) {
      return null;
    }
  }
  if (!request.body) {
    const text = await request.text();
    return Buffer.byteLength(text, "utf8") <= maxBytes ? text : null;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  return Buffer.concat(chunks, total).toString("utf8");
}
