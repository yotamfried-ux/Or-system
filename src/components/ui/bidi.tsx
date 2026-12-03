import { Fragment } from "react";

/** Isolates Latin/number runs inside Hebrew text so mixed strings keep their reading order. */
export function Bidi({ text }: { text: string }) {
  const parts = text.split(/([A-Za-z][A-Za-z0-9.+&'-]*(?:\s+[A-Za-z0-9.+&'-]+)*)/g);
  return <>{parts.map((p, i) => (i % 2 ? <bdi key={i}>{p}</bdi> : <Fragment key={i}>{p}</Fragment>))}</>;
}
