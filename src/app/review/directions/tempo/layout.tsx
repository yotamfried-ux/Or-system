import "@fontsource/secular-one/hebrew-400.css";
import "@fontsource/secular-one/latin-400.css";
import "@fontsource-variable/assistant/wght.css";
import "./tempo.css";

export default function TempoLayout({ children }: { children: React.ReactNode }) {
  return <div className="d-tempo">{children}</div>;
}
