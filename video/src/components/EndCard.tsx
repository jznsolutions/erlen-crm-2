import { AbsoluteFill, useCurrentFrame } from "remotion";
import { cinematic, ramp } from "../animations/easing";
import { COLORS, FONT, sec, useLayout } from "../styles/theme";
import { GoldDust } from "./Atmosphere";
import { LogoReveal } from "./Logo";

type Props = { claimAt: number; ctaAt: number; claim?: string; cta: string; button: string; note?: string; url?: string };

/** Schlussbild: Schwarz, Logo-Reveal mit Gold, Claim, Handlungsaufforderung. Zeiten in Sekunden ab Szenenbeginn. */
export const EndCard: React.FC<Props> = ({ claimAt, ctaAt, claim = "BUILT FOR MORE.", cta, button, note, url = "erlen-sales.de" }) => {
  const frame = useCurrentFrame();
  const L = useLayout();
  const c = ramp(frame, sec(claimAt), sec(claimAt) + 28, cinematic);
  const a = ramp(frame, sec(ctaAt), sec(ctaAt) + 26, cinematic);
  const b = ramp(frame, sec(ctaAt) + 9, sec(ctaAt) + 35, cinematic);
  const lift = ramp(frame, sec(ctaAt) - 12, sec(ctaAt) + 22);
  const glow = ramp(frame, 0, 40);
  const k = L.portrait ? 1 : 0.86;
  const ctaSize = Math.min(58 * k, (L.width - 120) / (cta.length * 0.8));
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.black, fontFamily: FONT, color: COLORS.white, alignItems: "center" }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 42% at 50% ${L.portrait ? 42 : 46}%, ${COLORS.navy}, transparent)`, opacity: glow }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 46% 16% at 50% ${L.portrait ? 42 : 42}%, ${COLORS.gold}30, transparent)`, opacity: glow * (0.7 + 0.3 * Math.sin(frame / 22)) }} />
      <GoldDust opacity={glow} />
      <div style={{ position: "absolute", top: L.portrait ? 640 - 90 * lift : 330 - 105 * lift, transform: `scale(${(1 + frame * 0.00012) * (1 - 0.08 * lift)})`, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <LogoReveal width={L.logo} delay={4} />
        <div style={{ marginTop: 56 * k, fontSize: 50 * k, fontWeight: 600, letterSpacing: `${0.42 - 0.14 * c}em`, marginRight: "-0.28em", color: COLORS.gold, opacity: c, filter: c < 1 ? `blur(${(1 - c) * 8}px)` : undefined, whiteSpace: "nowrap" }}>
          {claim}
        </div>
      </div>
      <div style={{ position: "absolute", top: L.portrait ? 1050 : 606, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        <div style={{ fontSize: ctaSize, fontWeight: 700, letterSpacing: "0.04em", whiteSpace: "nowrap", opacity: a, transform: `translateY(${(1 - a) * 30}px)` }}>{cta}</div>
        <div style={{ marginTop: (L.portrait ? 40 : 28) * k, padding: `${26 * k}px ${64 * k}px`, border: `2px solid ${COLORS.gold}`, color: COLORS.black, background: COLORS.gold, fontSize: 40 * k, fontWeight: 700, letterSpacing: "0.04em", opacity: b, transform: `translateY(${(1 - b) * 30}px)` }}>
          {button}
        </div>
        <div style={{ marginTop: (L.portrait ? 32 : 24) * k, fontSize: 38 * k, fontWeight: 600, letterSpacing: "0.06em", opacity: b }}>{url}</div>
        {note ? <div style={{ marginTop: (L.portrait ? 20 : 12) * k, fontSize: 34 * k, fontWeight: 500, opacity: b * 0.82 }}>{note}</div> : null}
      </div>
    </AbsoluteFill>
  );
};
