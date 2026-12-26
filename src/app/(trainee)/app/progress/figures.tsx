import type { MetricKey } from "@/lib/measurements";

// One plain figure for the whole screen, drawn as in a mirror: the right side of the body is on the right of the picture.
const torso = "M88 62v12c-4 6-22 7-28 14-4 6-1 26 3 40 3 10 11 18 10 28-1 12-11 22-12 40v26h78v-26c-1-18-11-28-12-40-1-10 7-18 10-28 4-14 7-34 3-40-6-7-24-8-28-14V62z";
const legs = "M61 210c0 40 6 66 8 92 1 22 0 50 3 78 1 6 14 6 16 0 2-26 6-60 7-86l5-68 5 68c1 26 5 60 7 86 2 6 15 6 16 0 3-28 2-56 3-78 2-26 8-52 8-92z";
const arms = "M61 98C48 130 44 160 37 206M139 98c13 32 17 62 24 108";

const Body = () => <><circle cx="100" cy="40" r="24" /><path d={torso} /><path d={legs} /><path d={arms} className="fig__arm" /></>;

/** Where the tape goes: [left x, right x, y]. */
const tape: Partial<Record<MetricKey, [number, number, number]>> = { chest: [62, 138, 116], waist: [73, 127, 152], abdomen: [70, 130, 170], hips: [60, 140, 206] };

/** The tape moves from one place to the next. For the weight there is a scale under the feet instead. */
export function TapeFigure({ spot, side }: { spot: MetricKey; side?: string | null }) {
  const left = side === "left", scale = spot === "weight";
  const [a, b, y] = spot === "thigh" ? (left ? [62, 98, 238] : [102, 138, 238]) : spot === "arm" ? (left ? [38, 60, 146] : [140, 162, 146]) : tape[spot] ?? [60, 140, 152];
  return (
    <svg className="fig" viewBox="20 8 160 396" aria-hidden="true" focusable="false">
      <Body />
      <rect className="fig__scale" x="52" y="388" width="96" height="13" rx="5" style={{ opacity: scale ? 1 : 0 }} />
      <g className="fig__band" style={{ transform: `translate(${a - 3}px, ${y}px) scale(${(b - a + 6) / 100}, 1)`, opacity: scale ? 0 : 1 }}>
        <path d="M0 0q50 12 100 0" className="fig__tape" /><path d="M0 0q50 12 100 0" className="fig__tape-in" />
      </g>
      {(spot === "arm" || spot === "thigh") && <><text x="158" y="266" className="fig__t">ימין</text><text x="44" y="266" className="fig__t">שמאל</text></>}
    </svg>
  );
}

/** How to stand for each photo. */
export function StanceFigure({ angle }: { angle: "front" | "side" | "back" }) {
  return (
    <svg className="fig" viewBox="0 0 200 400" aria-hidden="true" focusable="false">
      {angle === "side" ? <>
        <path d="M100 16a24 24 0 0 0-23 18l-6 10 6 4a24 24 0 1 0 23-32z" />
        <path d="M94 62v12c-10 6-16 14-20 28-3 10-2 16 2 24 4 10 4 18 2 30-2 14-3 30 0 48l6 14h40c6-10 8-22 4-34-4-10-8-18-8-32 0-20 8-34 6-52-2-14-8-22-18-26V62z" />
        <path d="M80 212c-1 36 2 62 4 88 1 26 0 52 1 80l-10 6c-2 4 2 6 8 6h20c4 0 5-4 4-8 0-30 4-58 6-84 3-28 12-56 11-88z" />
        <path d="M100 98c-1 34 2 62-3 104" className="fig__arm fig__arm--in" />
      </> : <>
        <Body />
        {angle === "front" ? <path d="M91 37h.01M109 37h.01M94 48q6 4 12 0M100 172h.01" className="fig__line" />
          : <path d="M80 28q20 16 40 0M100 92v78M84 100q-6 12 2 22M116 100q6 12-2 22" className="fig__line" />}
      </>}
    </svg>
  );
}
