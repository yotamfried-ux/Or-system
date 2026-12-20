import { waLink } from "@/content/business";

// Wording comes from the single canonical WhatsApp business config (src/content/business.ts).
export const WA = {
  general: waLink("general"), online: waLink("online"), premium: waLink("premium"), private: waLink("private"),
  shared: waLink("shared"), word: waLink("word"),
  compare: waLink({ text: "היי אור, אשמח להתייעץ בין Online Basic ל-Premium." }),
} as const;
