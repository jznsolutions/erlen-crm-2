import { Sequence, useCurrentFrame } from "remotion";
import { inOut } from "../animations/easing";
import type { VoiceLine } from "../data/voice";
import { COLORS, FONT, sec, useLayout } from "../styles/theme";

const MAX = { portrait: 52, landscape: 74 };

/** Teilt lange Sätze in möglichst gleich lange Zeilen, bevorzugt nach Kommas. Zeiten proportional zur Textlänge. */
const chunk = (l: VoiceLine, max: number) => {
  const words = l.text.split(" ");
  const count = Math.ceil(l.text.length / max);
  const parts: string[] = [];
  let start = 0;
  for (let k = 1; k < count; k++) {
    const target = (l.text.length * k) / count;
    let best = start + 1;
    let bestCost = Infinity;
    for (let i = start + 1; i < words.length; i++) {
      const cost = Math.abs(words.slice(0, i).join(" ").length - target) - (/[,:.]$/.test(words[i - 1]) ? 14 : 0);
      if (cost < bestCost) [best, bestCost] = [i, cost];
    }
    parts.push(words.slice(start, best).join(" "));
    start = best;
  }
  parts.push(words.slice(start).join(" "));
  const total = parts.reduce((n, p) => n + p.length, 0);
  let t = l.at;
  return parts.map((text, i) => {
    const d = (l.duration * text.length) / total;
    const c = { text, from: t, to: t + d + (i === parts.length - 1 ? 0.35 : 0) };
    t += d;
    return c;
  });
};

const Line: React.FC<{ text: string; duration: number }> = ({ text, duration }) => {
  const frame = useCurrentFrame();
  const L = useLayout();
  const opacity = inOut(frame, duration, 4, 4);
  return (
    <>
    {L.portrait ? (
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 900, opacity: opacity * 0.62, background: `linear-gradient(transparent, ${COLORS.black} 62%)` }} />
    ) : null}
    <div
      style={{
        position: "absolute", left: L.portrait ? 90 : 200, right: L.portrait ? 90 : 200, bottom: L.captionBottom, textAlign: "center",
        fontFamily: FONT, fontWeight: 600, fontSize: L.caption, lineHeight: 1.32, color: COLORS.white, textWrap: "balance",
        opacity, textShadow: "0 2px 6px rgba(0,0,0,.85), 0 0 34px rgba(0,0,0,.8)",
      }}
    >
      {text}
    </div>
    </>
  );
};

export const Captions: React.FC<{ lines: VoiceLine[] }> = ({ lines }) => {
  const { portrait } = useLayout();
  return (
    <>
      {lines.filter((l) => l.caption !== false).flatMap((l) => chunk(l, portrait ? MAX.portrait : MAX.landscape)).map((c, i) => {
        const d = Math.max(8, sec(c.to) - sec(c.from));
        return (
          <Sequence key={i} from={sec(c.from)} durationInFrames={d} name={`UT: ${c.text}`}>
            <Line text={c.text} duration={d} />
          </Sequence>
        );
      })}
    </>
  );
};
