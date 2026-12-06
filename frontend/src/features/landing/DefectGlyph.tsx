import { defectColor } from "@/lib/inspections/status";
import type { DefectClass } from "@/lib/inspections/types";

/** Small schematic drawing of each defect class: copper in neutral, the fault in its class colour. */
export function DefectGlyph({ defectClass }: { defectClass: DefectClass }) {
  const color = defectColor(defectClass);
  const copper = {
    stroke: "var(--neutral)",
    strokeOpacity: 0.55,
    strokeWidth: 8,
    strokeLinecap: "round" as const,
    fill: "none",
  };
  let art;
  switch (defectClass) {
    case "open":
      art = (
        <>
          <path d="M8 28 H40" {...copper} />
          <path d="M56 28 H88" {...copper} />
          <path
            d="M44 20 L52 36 M52 20 L44 36"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      );
      break;
    case "short":
      art = (
        <>
          <path d="M8 16 H88" {...copper} />
          <path d="M8 40 H88" {...copper} />
          <path d="M48 16 V40" stroke={color} strokeWidth="8" strokeLinecap="round" />
        </>
      );
      break;
    case "mousebite":
      art = (
        <>
          <path d="M8 28 H88" {...copper} strokeWidth={14} />
          <circle cx="48" cy="21" r="6" fill="var(--card)" stroke={color} strokeWidth="2.5" />
        </>
      );
      break;
    case "spur":
      art = (
        <>
          <path d="M8 32 H88" {...copper} />
          <path d="M48 30 L58 12" stroke={color} strokeWidth="5" strokeLinecap="round" />
        </>
      );
      break;
    case "copper":
      art = (
        <>
          <path d="M8 40 H88" {...copper} />
          <path d="M38 18 q8 -8 18 -2 q8 6 0 12 q-10 6 -18 0 q-5 -5 0 -10 z" fill={color} />
        </>
      );
      break;
    case "pin-hole":
      art = (
        <>
          <path d="M8 28 H88" {...copper} strokeWidth={14} />
          <circle cx="48" cy="28" r="3.5" fill="var(--card)" stroke={color} strokeWidth="2.5" />
        </>
      );
      break;
  }
  return (
    <svg viewBox="0 0 96 56" aria-hidden="true" focusable="false" className="h-14 w-24">
      {art}
    </svg>
  );
}
