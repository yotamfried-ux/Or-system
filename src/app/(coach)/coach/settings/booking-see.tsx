import { Icon } from "@/components/ui/icons";
import type { IconName } from "@/components/ui/icons";
import "./booking.css";

export const See = ({ lines }: { lines: string[] }) => <div className="bs-see"><h3>מה המתאמנת רואה</h3>{lines.map((x) => <p key={x}>{x}</p>)}</div>;
export const Fact = ({ icon, children }: { icon: IconName; children: React.ReactNode }) => <div className="bs-fact"><Icon name={icon} size={20} /><p>{children}</p></div>;
