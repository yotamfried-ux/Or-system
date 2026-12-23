// One design for every message the system sends. The plain text is the single source: blank lines separate
// paragraphs, and a line "label: https://…" is a link. The first link becomes the button; what follows it is
// secondary. Everything is inline and table-based because mail clients drop stylesheets and modern layout.
const INK = "#1A1A1A", MUTED = "#565656", LINE = "#E3E3E3", ACCENT = "#D8E95E";
const FONT = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";
const WHATSAPP = "https://wa.me/972503501535";

const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
// An address inside Hebrew text keeps its own direction, so its punctuation does not jump around.
const prose = (s) => escape(s).replace(/[^\s@<>;]+@[^\s@<>&]+\.[a-z]{2,}/gi, '<bdi dir="ltr">$&</bdi>');

/** @param {{subject:string,text:string,origin:string|null}} message */
export function renderEmailHtml({ subject, text, origin }) {
  const html = [];
  let button = false;
  const paragraph = (lines) => lines.length && html.push(button
    ? `<p style="margin:0 0 12px;${FONT}font-size:14px;line-height:1.6;color:${MUTED};">${lines.map(prose).join("<br>")}</p>`
    : `<p style="margin:0 0 16px;${FONT}font-size:16px;line-height:1.65;color:${INK};">${lines.map(prose).join("<br>")}</p>`);
  for (const block of text.trim().split(/\r?\n\s*\r?\n/)) {
    let lines = [];
    for (const line of block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const link = /^(?:([^:]{2,60}): )?(https?:\/\/\S+)$/.exec(line);
      if (!link) { lines.push(line); continue; }
      paragraph(lines); lines = [];
      const label = escape(link[1] ?? "להמשך"), url = escape(link[2]);
      if (button) {
        html.push(`<p style="margin:0 0 16px;${FONT}font-size:15px;line-height:1.6;"><a href="${url}" style="color:${INK};font-weight:700;text-decoration:underline;">${label}</a></p>`);
        continue;
      }
      button = true;
      html.push(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:8px 0 12px;"><tr><td align="center" bgcolor="${ACCENT}" style="background:${ACCENT};border-radius:12px;"><a href="${url}" style="display:block;padding:15px 24px;${FONT}font-size:17px;line-height:1.3;font-weight:700;color:${INK};text-decoration:none;">${label}</a></td></tr></table>
<p style="margin:0 0 20px;${FONT}font-size:12px;line-height:1.5;color:${MUTED};">הכפתור לא נפתח? אפשר להעתיק את הקישור לדפדפן:<br><a href="${url}" dir="ltr" style="color:${MUTED};word-break:break-all;">${url}</a></p>`);
    }
    paragraph(lines);
  }
  const preview = escape(text.trim().split(/\r?\n/).filter((l) => l.trim() && !/https?:/.test(l)).slice(0, 3).join(" ").slice(0, 140));
  const name = "Or Zandbank";
  return `<!doctype html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#F5F5F5;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preview}</div>
<table role="presentation" dir="rtl" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#F5F5F5" style="background:#F5F5F5;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" dir="rtl" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#FFFFFF" style="max-width:560px;background:#FFFFFF;border:1px solid ${LINE};border-radius:16px;overflow:hidden;">
<tr><td align="center" bgcolor="${INK}" style="background:${INK};color:#FFFFFF;${FONT}font-size:22px;line-height:1.4;">${origin ? `<img src="${escape(origin)}/or/mail-header.png" width="560" alt="${name}" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:#FFFFFF;">` : `<div style="padding:24px;">${name}</div>`}</td></tr>
<tr><td align="right" style="padding:28px 24px 12px;text-align:right;">
<h1 style="margin:0 0 16px;${FONT}font-size:24px;line-height:1.3;font-weight:700;color:${INK};">${prose(subject)}</h1>
${html.join("\n")}
</td></tr>
<tr><td align="right" style="padding:16px 24px 22px;border-top:1px solid ${LINE};text-align:right;${FONT}font-size:13px;line-height:1.6;color:${MUTED};">צריך עזרה? <a href="${WHATSAPP}" style="color:${INK};font-weight:700;">אפשר לכתוב לאור בוואטסאפ</a>.<br>זו הודעה אוטומטית, ותשובות אליה לא נקראות.</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}
