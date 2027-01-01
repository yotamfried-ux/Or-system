/** A line with ranges in it. Between two numbers a dash is turned around in Hebrew, so "8–12" is kept as one piece, left to right. */
export function Ranges({ text }: { text: string }) {
  return <>{text.split(/((?:RPE |RIR )?\d+(?:\.\d+)?(?:–\d+(?:\.\d+)?)?)/).map((part, i) => i % 2 ? <bdi key={i} dir="ltr" className="num nowrap">{part}</bdi> : part)}</>;
}
