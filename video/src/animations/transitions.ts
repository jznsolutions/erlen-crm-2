import type { CSSProperties } from "react";
import { cinematic, ramp } from "./easing";

export type Transition = "cut" | "dissolve" | "push" | "light" | "black";

export const TRANSITION_FRAMES: Record<Transition, number> = { cut: 0, dissolve: 14, push: 12, light: 16, black: 22 };

/** Stil der neu eintretenden Einstellung. Die alte liegt darunter und läuft weiter. */
export const enterStyle = (type: Transition, frame: number): CSSProperties => {
  const n = TRANSITION_FRAMES[type];
  if (type === "cut" || frame >= n) return {};
  const p = ramp(frame, 0, n);
  if (type === "push") {
    const q = ramp(frame, 0, n, cinematic);
    return { opacity: Math.min(1, p * 1.6), transform: `scale(${1.22 - 0.22 * q})`, filter: `blur(${(1 - q) * 14}px)` };
  }
  return { opacity: p };
};
