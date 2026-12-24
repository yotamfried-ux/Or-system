/**
 * Whether a weight looks like a slip of the finger, such as 635 for 63.5: far from what this exercise was done with last
 * time, or from the sets already entered today. An ordinary step up, and a weight already used today, never ask.
 */
export function unusualWeight(weight: number, before: number[], today: number[]) {
  const last = Math.max(0, ...before), now = Math.max(0, ...today);
  if (now && weight <= now * 1.5) return false;
  if (last) return (weight > last * 2 && weight - last >= 20) || (weight > 300 && weight > last * 1.5);
  return (now > 0 && weight > now * 3 && weight - now >= 20) || weight > 300;
}
