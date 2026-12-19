const CONTROL_OR_SPACE_RE = /[\\\s\u0000-\u001f\u007f]/;
const DANGEROUS_ENCODED_RE = /%(?:2e|2f|5c|7f|0[0-9a-f]|1[0-9a-f])/i;

/**
 * Returns true only for safe same-origin relative paths (starting with a single `/`).
 * Rejects protocol-relative URLs (`//evil.com`), absolute URLs (`https://evil.com`),
 * backslashes, control characters, whitespace, encoded traversal, and dot segments.
 */
export function isSafeRelativePath(target: unknown): target is string {
  if (typeof target !== "string" || target.length === 0 || target.length > 512) {
    return false;
  }
  if (!target.startsWith("/") || target.startsWith("//")) {
    return false;
  }
  if (CONTROL_OR_SPACE_RE.test(target) || DANGEROUS_ENCODED_RE.test(target)) {
    return false;
  }
  if (target.includes("/../") || target.endsWith("/..") || target.includes("/./")) {
    return false;
  }
  return true;
}

/**
 * Returns `target` if it is a safe same-origin relative path, otherwise `fallback`.
 */
export function safeRedirectPath(target: unknown, fallback = "/"): string {
  const safeFallback = isSafeRelativePath(fallback) ? fallback : "/";
  return isSafeRelativePath(target) ? target : safeFallback;
}
