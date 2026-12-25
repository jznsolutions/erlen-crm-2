import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { cinematic, ramp } from "../animations/easing";
import { COLORS, FONT, sec, useLayout } from "../styles/theme";

type Props = { lines: string[]; from: number; to: number; size?: number; gold?: string; y?: number; stagger?: number };

const Lines: React.FC<Props & { duration: number }> = ({ lines, duration, size, gold, y = 0, stagger = 1.1 }) => {
  const frame = useCurrentFrame();
  const L = useLayout();
  const out = ramp(frame, duration - 14, duration - 1);
  let index = 0;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: 1 - out, filter: out > 0 ? `blur(${out * 10}px)` : undefined }}>
      {/* sorgt auch über hellen Bildstellen für Lesbarkeit */}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 28% at 50% ${50 + y}%, ${COLORS.black}cc, transparent)`, opacity: ramp(frame, 0, 12) }} />
      <div
        style={{
          position: "relative", top: `${y}%`, textAlign: "center", fontFamily: FONT, fontWeight: 650, color: COLORS.white,
          fontSize: size ?? L.headline, lineHeight: 1.16, textTransform: "uppercase",
          letterSpacing: `${0.03 + 0.03 * ramp(frame, 0, duration, (t) => t)}em`, maxWidth: L.width - L.margin * 1.2,
        }}
      >
        {lines.map((line, li) => (
          <div key={li} style={{ whiteSpace: "nowrap", color: line === gold ? COLORS.gold : undefined }}>
            {[...line].map((c, ci) => {
              const p = ramp(frame, index * stagger, index++ * stagger + 22, cinematic);
              return (
                <span key={ci} style={{ display: "inline-block", whiteSpace: "pre", opacity: p, transform: `translateY(${(1 - p) * 0.45}em)`, filter: p < 1 ? `blur(${(1 - p) * 12}px)` : undefined }}>
                  {c}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/** Typografische Einblendung, Buchstabe für Buchstabe aus der Unschärfe. from/to in Sekunden. */
export const Headline: React.FC<Props> = (props) => {
  const d = sec(props.to) - sec(props.from);
  return (
    <Sequence from={sec(props.from)} durationInFrames={d} name={`Text: ${props.lines.join(" ")}`}>
      <Lines {...props} duration={d} />
    </Sequence>
  );
};

const Word: React.FC<{ word: string; duration: number }> = ({ word, duration }) => {
  const frame = useCurrentFrame();
  const L = useLayout();
  const p = ramp(frame, 0, 9, cinematic);
  const out = ramp(frame, duration - 4, duration);
  const text = word.replace(/\.$/, "");
  const size = Math.min(L.word, (L.width * (L.portrait ? 0.88 : 0.76)) / (text.length * 0.80 + 0.3));
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: p * (1 - out) }}>
      <AbsoluteFill style={{ backgroundColor: COLORS.black, opacity: 0.38 }} />
      <div
        style={{
          fontFamily: FONT, fontWeight: 800, fontSize: size, letterSpacing: "0.02em", color: COLORS.white, whiteSpace: "nowrap",
          transform: `scale(${1.16 - 0.16 * p + frame * 0.0012})`, filter: p < 1 ? `blur(${(1 - p) * 16}px)` : undefined,
        }}
      >
        {text}
        <span style={{ color: COLORS.gold }}>.</span>
      </div>
    </AbsoluteFill>
  );
};

/** Schlagworte im Takt der Musik */
export const PowerWords: React.FC<{ words: string[]; from: number; each: number }> = ({ words, from, each }) => (
  <>
    {words.map((w, i) => (
      <Sequence key={w} from={sec(from + i * each)} durationInFrames={sec(each)} name={`Wort: ${w}`}>
        <Word word={w} duration={sec(each)} />
      </Sequence>
    ))}
  </>
);
