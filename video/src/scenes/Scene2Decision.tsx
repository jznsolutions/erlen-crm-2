import { ShotSequence } from "../components/ShotSequence";
import { SCENE_TAIL, type SceneProps } from "./types";

/** THE DECISION – Close-ups, Schnitte auf der Zählzeit */
export const Scene2Decision: React.FC<SceneProps> = ({ duration }) => (
  <ShotSequence
    duration={duration}
    tail={SCENE_TAIL}
    shots={[
      { id: "suit", at: 0, enter: "black", move: { from: 1.02, to: 1.1 } },
      { id: "shoes", at: 2.5, move: { from: 1.02, to: 1.06 } },
      { id: "key", at: 4.5, move: { from: 1.08, to: 1.02 } },
      { id: "door", at: 6.5, enter: "dissolve", move: { from: 1.0, to: 1.08 } },
      { id: "team_walk", at: 8.5, enter: "light", move: { from: 1.02, to: 1.1 } },
    ]}
  />
);
