import { useCurrentFrame } from "remotion";
import { cinematic, ramp } from "../animations/easing";
import paths from "../data/logo-paths.json";
import { COLORS } from "../styles/theme";

/** ERLEN-Logo (Vektor-Nachzeichnung des Originals) mit goldener Kontur, Füllung und Lichtlauf. */
export const LogoReveal: React.FC<{ width: number; delay?: number }> = ({ width, delay = 0 }) => {
  const f = useCurrentFrame() - delay;
  const [, , vw, vh] = paths.viewBox;
  const glint = ramp(f, 26, 70);
  const sub = ramp(f, 26, 54, cinematic);
  const line = ramp(f, 30, 62, cinematic);
  const gx = -500 + glint * 2500;
  const [lineL, lineR] = paths.line.split(/(?<=Z)/);
  return (
    <svg viewBox={`-20 -20 ${vw + 40} ${vh + 40}`} width={width} style={{ overflow: "visible", display: "block" }}>
      <defs>
        <linearGradient id="glint" gradientUnits="userSpaceOnUse" x1={gx - 260} x2={gx + 260} y1="0" y2="120">
          <stop offset="0" stopColor={COLORS.gold} stopOpacity="0" />
          <stop offset="0.45" stopColor={COLORS.gold} />
          <stop offset="0.55" stopColor={COLORS.goldLight} />
          <stop offset="1" stopColor={COLORS.gold} stopOpacity="0" />
        </linearGradient>
      </defs>
      {paths.word.map((d, i) => {
        const draw = ramp(f, i * 3, i * 3 + 30);
        const fill = ramp(f, 14 + i * 3, 38 + i * 3);
        return (
          <g key={i} fillRule="evenodd">
            <path d={d} fill={COLORS.white} opacity={fill} />
            <path d={d} fill="none" stroke={COLORS.gold} strokeWidth={5} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} opacity={f < 0 ? 0 : 1 - ramp(f, 34 + i * 3, 58 + i * 3)} />
            {glint > 0 && glint < 1 ? <path d={d} fill="url(#glint)" /> : null}
          </g>
        );
      })}
      <path d={paths.sub} fill={COLORS.white} opacity={sub} transform={`translate(0 ${(1 - sub) * 26})`} />
      <path d={lineL} fill={COLORS.gold} style={{ transformOrigin: "121px 381px", transform: `scaleX(${line})` }} />
      <path d={lineR} fill={COLORS.gold} style={{ transformOrigin: "1387px 381px", transform: `scaleX(${line})` }} />
    </svg>
  );
};
