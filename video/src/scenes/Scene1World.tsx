import { AbsoluteFill, useCurrentFrame } from "remotion";
import { ramp } from "../animations/easing";
import { Headline } from "../components/Headline";
import { ShotSequence } from "../components/ShotSequence";
import { COLORS, sec, useLayout } from "../styles/theme";
import { SCENE_TAIL, type SceneProps } from "./types";

/** THE WORLD DOESN'T WAIT – Schwarz, dann taucht die Stadt auf */
export const Scene1World: React.FC<SceneProps> = ({ duration }) => {
  const frame = useCurrentFrame();
  const { portrait } = useLayout();
  return (
    <AbsoluteFill>
      <ShotSequence
        duration={duration}
        tail={SCENE_TAIL}
        shots={[
          { id: "city_night", at: 0, move: { from: 1.0, to: 1.06 }, dim: 0.95 },
          { id: "city_rain", at: 4.3, enter: "dissolve", move: { from: 1.04, to: 1.1 } },
        ]}
      />
      <AbsoluteFill style={{ backgroundColor: COLORS.black, opacity: 1 - ramp(frame, sec(0.5), sec(2.8)) }} />
      <Headline lines={portrait ? ["Everyone", "has a dream."] : ["Everyone has a dream."]} from={1.2} to={3.9} y={-6} />
      <Headline lines={portrait ? ["Few are", "willing to", "build it."] : ["Few are willing", "to build it."]} gold="build it." from={4.5} to={7.8} y={-6} />
    </AbsoluteFill>
  );
};
