import { Children, cloneElement, isValidElement, type CSSProperties, type ReactNode } from "react";

/**
 * Splits heading text into word spans so CSS can reveal them one after another
 * (blur → sharp, as in the reference Or's team liked). Pure render: the same
 * markup on server and client, so it is hydration-safe and works without JS
 * (words stay fully visible unless `.v5-armed` is set by Chrome).
 */
export function Words({ children, start = 0 }: { children: ReactNode; start?: number }) {
  let i = start;
  const split = (node: ReactNode): ReactNode =>
    Children.map(node, (c) => {
      if (typeof c === "string") {
        return c.split(/(\s+)/).map((w, k) =>
          !w || /^\s+$/.test(w) ? w : <span key={k} className="v5-w" style={{ "--i": i++ } as CSSProperties}>{w}</span>,
        );
      }
      if (isValidElement<{ children?: ReactNode }>(c) && c.props.children !== undefined) {
        return cloneElement(c, undefined, split(c.props.children));
      }
      return c;
    });
  return <>{split(children)}</>;
}
