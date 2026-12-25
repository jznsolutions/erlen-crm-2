import { ShotSequence } from "../components/ShotSequence";
import { SCENE_TAIL, type SceneProps } from "./types";

/** THE OPPORTUNITY – ruhiger: Haustür, Kundengespräch, Teamleiter, Training */
export const Scene4Opportunity: React.FC<SceneProps> = ({ duration }) => (
  <ShotSequence
    duration={duration}
    tail={SCENE_TAIL}
    shots={[
      { id: "haustuer", at: 0, enter: "light", move: { from: 1.02, to: 1.12 } },
      { id: "doorstep", at: 3.5, enter: "dissolve", move: { from: 1.02, to: 1.08 } },
      { id: "handshake", at: 6.5, enter: "dissolve", offset: 0.6, move: { from: 1.02, to: 1.08 } },
      { id: "lead_support", at: 9, enter: "dissolve", move: { from: 1.02, to: 1.08 } },
      { id: "training", at: 12, enter: "push", move: { from: 1.02, to: 1.08 } },
    ]}
  />
);
