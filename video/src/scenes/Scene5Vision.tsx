import { AbsoluteFill } from "remotion";
import { PowerWords } from "../components/Headline";
import { ShotSequence } from "../components/ShotSequence";
import type { SceneProps } from "./types";

/** THE VISION – emotionaler Höhepunkt, vier Worte auf vier Schläge. Endet hart: Stille vor dem Logo. */
export const Scene5Vision: React.FC<SceneProps> = ({ duration }) => (
  <AbsoluteFill>
    <ShotSequence
      duration={duration}
      shots={[
        { id: "stairs", at: 0, enter: "light", move: { from: 1.0, to: 1.08 } },
        { id: "team_walk", at: 3.5, enter: "push", move: { from: 1.14, to: 1.24 } },
        { id: "rooftop", at: 6.5, enter: "dissolve", move: { from: 1.02, to: 1.1 } },
        { id: "shoes", at: 10.5, enter: "push", move: { from: 1.06, to: 1.12 } },
        { id: "stairs", at: 11.5, offset: 1.5, move: { from: 1.1, to: 1.18 } },
        { id: "skyline", at: 12.5, move: { from: 1.02, to: 1.08 } },
        { id: "rooftop", at: 13.5, offset: 2.6, move: { from: 1.08, to: 1.14 } },
      ]}
    />
    <PowerWords words={["DISCIPLINE.", "AMBITION.", "GROWTH.", "TEAMWORK."]} from={10.5} each={1} />
  </AbsoluteFill>
);
