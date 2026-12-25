import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { ramp } from "../animations/easing";
import { GoldDust } from "../components/Atmosphere";
import { LogoReveal } from "../components/Logo";
import { ShotSequence } from "../components/ShotSequence";
import { COLORS, sec, useLayout } from "../styles/theme";
import { SCENE_TAIL, type SceneProps } from "./types";

const LOGO_SECONDS = 3;

const LogoMoment: React.FC = () => {
  const frame = useCurrentFrame();
  const L = useLayout();
  const d = sec(LOGO_SECONDS);
  const out = ramp(frame, d - 2, d + 12);
  return (
    <AbsoluteFill style={{ opacity: Math.min(ramp(frame, 0, 8), 1 - out), justifyContent: "center", alignItems: "center" }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 50%, ${COLORS.navy}, ${COLORS.black} 78%)`, opacity: 0.9 }} />
      <GoldDust count={34} />
      <div style={{ transform: `translateY(${L.portrait ? -90 : -10}px) scale(${0.98 + frame * 0.0004 + out * 0.12})` }}>
        <LogoReveal width={L.logo} delay={2} />
      </div>
    </AbsoluteFill>
  );
};

/** THE BRAND – Logo-Moment, danach das Team bei der Arbeit */
export const Scene3Brand: React.FC<SceneProps> = ({ duration }) => (
  <AbsoluteFill>
    <ShotSequence
      duration={duration}
      tail={SCENE_TAIL}
      shots={[
        { id: "meeting", at: 0, enter: "dissolve", move: { from: 1.0, to: 1.09 } },
        { id: "prep", at: 5.5, enter: "push", move: { from: 1.03, to: 1.08 } },
        { id: "coaching", at: 8, move: { from: 1.04, to: 1.1 } },
        { id: "street", at: 10, enter: "dissolve", move: { from: 1.0, to: 1.08 } },
        { id: "team_track", at: 12.5, enter: "push", move: { from: 1.04, to: 1.08 } },
      ]}
    />
    <Sequence durationInFrames={sec(LOGO_SECONDS) + 12} name="Logo">
      <LogoMoment />
    </Sequence>
  </AbsoluteFill>
);
