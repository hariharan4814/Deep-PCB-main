import { cn } from "@/lib/utils";

const TRACES = [
  "M0 80 H180 L230 130 H420 L470 80 H640",
  "M0 210 H110 L170 270 H360 L410 220 H560 L600 260 H800",
  "M120 0 V70 L170 120 V240",
  "M520 0 V110 L470 160 V300 L520 350 V480",
  "M800 120 H690 L640 170 V330 L590 380 H420",
  "M0 400 H200 L250 350 H330 L380 400 H800",
  "M300 480 V420 L350 370 V300",
];

const VIAS: ReadonlyArray<[number, number]> = [
  [180, 80],
  [420, 130],
  [640, 80],
  [110, 210],
  [360, 270],
  [560, 220],
  [170, 120],
  [470, 160],
  [520, 350],
  [690, 120],
  [590, 380],
  [200, 400],
  [330, 350],
  [350, 300],
];

/** Decorative animated circuit traces. Purely ornamental, hidden from assistive technology. */
export function CircuitBackdrop({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 800 480"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={cn("pointer-events-none absolute inset-0 size-full", className)}
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {TRACES.map((d, index) => (
          <path
            key={d}
            d={d}
            pathLength={100}
            data-anim
            className="animate-trace-draw stroke-primary/25"
            strokeWidth={2}
            style={{ animationDelay: `${index * 160}ms` }}
          />
        ))}
        {TRACES.map((d, index) => (
          <path
            key={`pulse-${d}`}
            d={d}
            pathLength={100}
            data-anim
            className="animate-trace-pulse stroke-primary"
            strokeWidth={2.5}
            style={{ animationDelay: `${index * 700}ms`, animationDuration: `${5 + (index % 3)}s` }}
          />
        ))}
      </g>
      {VIAS.map(([cx, cy], index) => (
        <g key={`${cx}-${cy}`}>
          <circle
            cx={cx}
            cy={cy}
            r={6}
            className="fill-background stroke-primary/40"
            strokeWidth={2}
          />
          <circle
            cx={cx}
            cy={cy}
            r={2.5}
            data-anim
            className="animate-via-blink fill-primary"
            style={{ animationDelay: `${(index % 5) * 500}ms` }}
          />
        </g>
      ))}
    </svg>
  );
}
