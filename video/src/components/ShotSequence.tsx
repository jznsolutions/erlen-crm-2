import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { ramp } from "../animations/easing";
import { enterStyle, TRANSITION_FRAMES, type Transition } from "../animations/transitions";
import type { ShotId } from "../data/shots";
import { COLORS, sec } from "../styles/theme";
import { Footage, type Move } from "./Footage";

export type ShotCue = {
  id: ShotId;
  /** Beginn relativ zur Szene in Sekunden */
  at: number;
  enter?: Transition;
  move?: Move;
  /** Startpunkt im Clip in Sekunden */
  offset?: number;
  blur?: number;
  dim?: number;
};

const Enter: React.FC<{ type: Transition; children: React.ReactNode }> = ({ type, children }) => {
  const frame = useCurrentFrame();
  const n = TRANSITION_FRAMES[type];
  const flash = type === "light" ? Math.max(0, 1 - Math.abs(frame - n * 0.45) / (n * 0.75)) : 0;
  return (
    <>
      {type === "black" ? <AbsoluteFill style={{ backgroundColor: COLORS.black, opacity: ramp(frame, 0, n * 0.4) }} /> : null}
      <AbsoluteFill style={type === "black" ? { opacity: ramp(frame, n * 0.4, n) } : enterStyle(type, frame)}>{children}</AbsoluteFill>
      {flash > 0 ? (
        <AbsoluteFill
          style={{
            opacity: flash * 0.75, mixBlendMode: "screen",
            background: `radial-gradient(ellipse at ${20 + frame * 4}% 45%, ${COLORS.goldLight}, ${COLORS.gold}88 30%, transparent 70%)`,
          }}
        />
      ) : null}
    </>
  );
};

/** Schnittfolge. Jede Einstellung läuft unter der nächsten weiter, bis deren Übergang fertig ist. */
export const ShotSequence: React.FC<{ shots: ShotCue[]; duration: number; tail?: number }> = ({ shots, duration, tail = 0 }) => (
  <AbsoluteFill>
    {shots.map((s, i) => {
      const next = shots[i + 1];
      const start = sec(s.at);
      const len = (next ? sec(next.at) + TRANSITION_FRAMES[next.enter ?? "cut"] : sec(duration) + tail) - start;
      return (
        <Sequence key={i} from={start} durationInFrames={len} name={`Bild: ${s.id}`} premountFor={15}>
          <Enter type={s.enter ?? "cut"}>
            <Footage id={s.id} duration={len} move={s.move} offset={s.offset} blur={s.blur} dim={s.dim} />
          </Enter>
        </Sequence>
      );
    })}
  </AbsoluteFill>
);
