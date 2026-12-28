import { WAY, type Way } from "@/lib/price";

/** פרונטלי or אונליין: the same two words and colours on every screen. */
export const WayTag = ({ way }: { way: Way | null }) => way && <span className={`way way--${way}`}>{WAY[way]}</span>;
