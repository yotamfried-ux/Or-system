import "@fontsource-variable/noto-sans-hebrew";
import "./petal.css";

export default function PetalLayout({ children }: { children: React.ReactNode }) {
  return <div className="d-petal">{children}</div>;
}
