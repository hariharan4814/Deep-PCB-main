import { useEffect } from "react";

/**
 * One passive, frame-throttled pointer listener for the whole app. It only writes CSS custom
 * properties on the element under the pointer, so React never re-renders and the browser
 * animates with transforms and opacity alone.
 *
 * - [data-spotlight]     gets --mx / --my (px inside the element) for a soft highlight
 * - [data-pointer-glow]  gets --gx / --gy (px inside the element) for a large trailing glow
 * - [data-tilt]          gets --rx / --ry (deg) for a slight 3D tilt
 *
 * Skipped on touch devices and when the visitor prefers reduced motion.
 */
export function PointerEffects() {
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;

    let frame = 0;
    let latest: PointerEvent | null = null;
    let tilted: HTMLElement | null = null;

    const resetTilt = () => {
      if (!tilted) return;
      tilted.style.setProperty("--rx", "0deg");
      tilted.style.setProperty("--ry", "0deg");
      tilted = null;
    };

    const apply = () => {
      frame = 0;
      const event = latest;
      if (!event || !(event.target instanceof Element)) return;
      const { clientX, clientY, target } = event;

      const spot = target.closest<HTMLElement>("[data-spotlight]");
      if (spot) {
        const rect = spot.getBoundingClientRect();
        spot.style.setProperty("--mx", `${clientX - rect.left}px`);
        spot.style.setProperty("--my", `${clientY - rect.top}px`);
      }

      const glow = target.closest<HTMLElement>("[data-pointer-glow]");
      if (glow) {
        const rect = glow.getBoundingClientRect();
        glow.style.setProperty("--gx", `${clientX - rect.left}px`);
        glow.style.setProperty("--gy", `${clientY - rect.top}px`);
      }

      const tilt = target.closest<HTMLElement>("[data-tilt]");
      if (tilt !== tilted) resetTilt();
      if (tilt) {
        const rect = tilt.getBoundingClientRect();
        const x = (clientX - rect.left) / rect.width - 0.5;
        const y = (clientY - rect.top) / rect.height - 0.5;
        tilt.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
        tilt.style.setProperty("--rx", `${(-y * 8).toFixed(2)}deg`);
        tilted = tilt;
      }
    };

    const onMove = (event: PointerEvent) => {
      latest = event;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => resetTilt();

    // Attach a moment after load: the page finishes becoming interactive first, and the
    // effects never compete with it.
    const attach = setTimeout(() => {
      document.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }, 1200);
    return () => {
      clearTimeout(attach);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
