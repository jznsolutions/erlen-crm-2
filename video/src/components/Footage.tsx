import { Video } from "@remotion/media";
import { AbsoluteFill, getStaticFiles, Img, staticFile, useCurrentFrame } from "remotion";
import { ramp } from "../animations/easing";
import { SHOTS, type ShotDef, type ShotId } from "../data/shots";
import { COLORS, FONT, FPS, useLayout } from "../styles/theme";
import { useFilmOptions } from "./FilmOptions";

export type Move = { from?: number; to?: number; x?: [number, number]; y?: [number, number] };

const resolve = (id: ShotId, portrait: boolean) => {
  const files = new Set(getStaticFiles().map((f) => f.name));
  const candidates = portrait ? [`videos/final/${id}-9x16.mp4`, `videos/final/${id}.mp4`] : [`videos/final/${id}.mp4`];
  const real = candidates.find((c) => files.has(c));
  return { file: real ?? SHOTS[id].file, real: Boolean(real) };
};

/** Eine Einstellung: Clip oder Standbild mit Kamerabewegung und einheitlichem Color Grading. */
export const Footage: React.FC<{ id: ShotId; duration: number; move?: Move; offset?: number; blur?: number; dim?: number }> = ({
  id,
  duration,
  move = {},
  offset = 0,
  blur = 0,
  dim = 1,
}) => {
  const frame = useCurrentFrame();
  const { portrait } = useLayout();
  const { placeholderLabels } = useFilmOptions();
  const def: ShotDef = SHOTS[id];
  const { file, real } = resolve(id, portrait);
  const p = frame / Math.max(1, duration);
  const mix = (r: [number, number] | undefined) => (r ? r[0] + (r[1] - r[0]) * p : 0);
  const crop = (portrait ? def.crop?.portrait : def.crop?.landscape) ?? 1;
  const scale = crop * ((move.from ?? 1.02) + ((move.to ?? 1.08) - (move.from ?? 1.02)) * p);
  const position = (portrait ? def.focus?.portrait : def.focus?.landscape) ?? "50% 50%";
  const style: React.CSSProperties = { width: "100%", height: "100%", objectPosition: position };
  // 3D-Platzhalter werden exakt auf die Einstellungslänge gestreckt (Zeitlupe), echte Clips laufen in Originalgeschwindigkeit
  const rate = real || def.kind !== "placeholder" ? 1 : Math.min(1.5, Math.max(0.5, (def.length - offset - 0.1) / (duration / FPS)));

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.black, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale}) translate(${mix(move.x)}%, ${mix(move.y)}%)`,
          transformOrigin: position,
          filter: `brightness(${(def.exposure ?? 1) * dim}) contrast(1.12) saturate(0.86)${blur ? ` blur(${blur}px)` : ""}`,
        }}
      >
        {!real && def.length === 0 ? (
          <Img src={staticFile(file)} style={{ ...style, objectFit: "cover" }} />
        ) : (
          <Video src={staticFile(file)} muted playbackRate={rate} trimBefore={Math.round(offset * FPS)} objectFit="cover" style={style} />
        )}
      </AbsoluteFill>
      {/* Grading: Schatten Richtung Navy, Lichter leicht golden */}
      <AbsoluteFill style={{ backgroundColor: COLORS.navy, mixBlendMode: "lighten", opacity: 0.55 }} />
      <AbsoluteFill style={{ background: `linear-gradient(200deg, ${COLORS.gold}, transparent 55%)`, mixBlendMode: "soft-light", opacity: 0.28 }} />
      {placeholderLabels && !real && def.kind === "placeholder" ? (
        <div
          style={{
            position: "absolute", top: portrait ? 190 : 160, left: 50, padding: "10px 18px", fontFamily: FONT, fontSize: 24, fontWeight: 600,
            color: COLORS.black, background: COLORS.gold, opacity: ramp(frame, 0, 4),
          }}
        >
          PLATZHALTER · {id} · {def.title}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
