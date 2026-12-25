import { Easing, interpolate } from "remotion";

export const cinematic = Easing.bezier(0.16, 1, 0.3, 1);
export const smooth = Easing.bezier(0.45, 0, 0.2, 1);

/** Geklemmter Verlauf 0 → 1 zwischen zwei Frames */
export const ramp = (frame: number, from: number, to: number, easing = smooth) =>
  interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });

/** Ein- und Ausblenden innerhalb einer Dauer */
export const inOut = (frame: number, duration: number, fadeIn: number, fadeOut: number) =>
  Math.min(ramp(frame, 0, fadeIn), 1 - ramp(frame, duration - fadeOut, duration));
