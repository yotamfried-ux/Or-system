/** How much of what was planned was done. The numbers stand beside it in words. */
export const Meter = ({ done, due }: { done: number; due: number }) =>
  <span className="meter" aria-hidden="true"><i style={{ inlineSize: `${due ? Math.min(100, 100 * done / due) : 0}%` }} /></span>;
