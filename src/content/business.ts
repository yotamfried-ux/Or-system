// Canonical public business contact configuration (owner-confirmed 2026-12-12,
// docs/specification/client-source/landing-2026-12-12/README.md). The only place the WhatsApp number lives.
export const WHATSAPP = { local: "0503501535", international: "+972503501535", waNumber: "972503501535" } as const;

/** Given by Yotam on 2026-12-30. */
export const INSTAGRAM = { name: "orzandbank0", url: "https://www.instagram.com/orzandbank0" } as const;

export type WaTopic = "general" | "online" | "basic" | "premium" | "private" | "shared" | "frontal" | "word";

// Contextual, visitor-initiated prefilled messages. Nothing is sent automatically.
export const WA_MESSAGES: Record<WaTopic, string> = {
  general: "היי אור, אשמח לשמוע פרטים על הליווי שלך ולבדוק התאמה.",
  online: "היי אור, אשמח לקבל פרטים על מסלולי הליווי אונליין.",
  basic: "היי אור, אשמח לקבל פרטים על מסלול BASIC.",
  premium: "היי אור, אשמח לקבל פרטים על מסלול PREMIUM.",
  private: "היי אור, אשמח לקבל פרטים על אימונים אישיים.",
  shared: "היי אור, אשמח לקבל פרטים על אימונים בקבוצה קטנה.",
  frontal: "היי אור, אשמח לקבל פרטים על האימונים הפרונטליים (אישי או קבוצה קטנה).",
  // Or's closing section: the first step is one word.
  word: "כוח",
};

/** https://wa.me link with a URL-encoded Hebrew message. */
export function waLink(topicOrText: WaTopic | { text: string }): string {
  const text = typeof topicOrText === "string" ? WA_MESSAGES[topicOrText] : topicOrText.text;
  return `https://wa.me/${WHATSAPP.waNumber}?text=${encodeURIComponent(text)}`;
}
