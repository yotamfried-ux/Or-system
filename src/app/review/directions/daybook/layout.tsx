import "@fontsource-variable/noto-serif-hebrew/index.css";
import "@fontsource/ibm-plex-sans-hebrew/400.css";
import "@fontsource/ibm-plex-sans-hebrew/500.css";
import "@fontsource/ibm-plex-sans-hebrew/600.css";
import "@fontsource/ibm-plex-sans-hebrew/700.css";
import "./daybook.css";

export default function DaybookLayout({ children }: { children: React.ReactNode }) {
  return <div className="d-daybook">{children}</div>;
}
