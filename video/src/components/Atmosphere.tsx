import { AbsoluteFill, random, staticFile, useCurrentFrame } from "remotion";
import { COLORS, useLayout } from "../styles/theme";

/** Filmkorn, Vignette und Kinobalken über dem gesamten Film */
export const FilmLook: React.FC = () => {
  const frame = useCurrentFrame();
  const { bar } = useLayout();
  const x = Math.floor(random(`gx${frame}`) * 512);
  const y = Math.floor(random(`gy${frame}`) * 512);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 48%, transparent 45%, rgba(4,5,9,0.62) 100%)" }} />
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("images/grain.png")})`, backgroundPosition: `${x}px ${y}px`, mixBlendMode: "overlay", opacity: 0.17 }} />
      {bar ? (
        <>
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: bar, background: "#000" }} />
          <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: bar, background: "#000" }} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

/** Feiner, unscharfer Goldstaub für die Logo-Momente */
export const GoldDust: React.FC<{ count?: number; opacity?: number }> = ({ count = 46, opacity = 1 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useLayout();
  return (
    <AbsoluteFill style={{ opacity }}>
      {Array.from({ length: count }, (_, i) => {
        const r = (k: string) => random(`${k}${i}`);
        const depth = r("d");
        const size = 2 + depth * 9;
        const x = r("x") * width + Math.sin(frame / (50 + r("w") * 60) + i) * 26;
        const y = (((r("y") * height - frame * (0.25 + depth * 0.7)) % height) + height) % height;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(frame / (24 + r("t") * 40) + i * 2));
        return (
          <div
            key={i}
            style={{
              position: "absolute", left: x, top: y, width: size, height: size, borderRadius: "50%",
              background: COLORS.gold, opacity: tw * (0.5 - depth * 0.32), filter: `blur(${depth * 3.5}px)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
