import type { Metadata, Viewport } from "next";
import "@fontsource-variable/noto-sans-hebrew";
import "@fontsource-variable/noto-serif-hebrew";
import "./globals.css";
import "@/styles/ds.css";
import { variant } from "@/lib/variant";
import "@/components/variants/variants.css";

export const metadata: Metadata = {
  title: { default: "OR", template: "%s · OR" },
  description: "אימונים וליווי אישי עם אור",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Hebrew-first: the document is RTL; LTR fragments (numbers, emails, English
// names) are isolated where they appear.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const v = await variant();
  return (
    <html lang="he" dir="rtl" data-v={v}>
      <body>
        <a className="skip" href="#main">דילוג לתוכן</a>
        {children}
      </body>
    </html>
  );
}
