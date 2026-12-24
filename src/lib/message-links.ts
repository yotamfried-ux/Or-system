export type MessagePart = { text: string; href?: string };

/** Splits a message into plain text and web addresses. Only http and https become links; the rest stays as it was typed. */
export function messageParts(body: string): MessagePart[] {
  const parts: MessagePart[] = [];
  let at = 0;
  for (const found of body.matchAll(/(?<![\p{L}\p{N}@/.])(?:https?:\/\/|www\.)[^\s<>"'`\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/giu)) {
    let text = found[0];
    // Punctuation that closes the sentence is not part of the address. A closing bracket is, when it was opened inside.
    for (let last = text.at(-1)!; /[.,;:!?…״”׳’)\]}*]/.test(last); last = text.at(-1)!) {
      if (last === ")" && text.split("(").length === text.split(")").length) break;
      text = text.slice(0, -1);
    }
    const href = address(text);
    if (!href) continue;
    if (found.index > at) parts.push({ text: body.slice(at, found.index) });
    parts.push({ text, href });
    at = found.index + text.length;
  }
  if (at < body.length) parts.push({ text: body.slice(at) });
  return parts;
}

function address(text: string) {
  try {
    const url = new URL(/^www\./i.test(text) ? "https://" + text : text);
    // user@host hides where the link really leads.
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
