import { Audio } from "@remotion/media";
import { interpolate, Sequence, staticFile } from "remotion";
import type { VoiceLine } from "../data/voice";
import { FPS, sec } from "../styles/theme";
import { useFilmOptions } from "./FilmOptions";

export type SfxName = "city" | "cloth" | "door" | "impact" | "keys" | "step-single" | "steps" | "whoosh";
export type SfxCue = { name: SfxName; at: number; gain?: number };

/** 0 = Musik frei, 1 = Sprecher aktiv */
const duckAt = (t: number, lines: VoiceLine[]) =>
  Math.max(0, ...lines.map((l) => interpolate(t, [l.at - 0.25, l.at, l.at + l.duration, l.at + l.duration + 0.55], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));

/** Musik mit automatischer Absenkung unter dem Sprecher, Voice-over-Spur und Geräusche */
export const Soundtrack: React.FC<{ music: string; voice: VoiceLine[]; sfx: SfxCue[] }> = ({ music, voice, sfx }) => {
  const o = useFilmOptions();
  const spoken = voice.filter((l) => l.hasAudio);
  return (
    <>
      <Audio src={staticFile(`audio/music/${music}.flac`)} volume={(f) => o.musicVolume * (1 - 0.62 * duckAt(f / FPS, spoken))} />
      {spoken.map((l) => (
        <Sequence key={l.id} from={sec(l.at)} durationInFrames={sec(l.duration + 0.3)} name={`Stimme: ${l.id}`}>
          <Audio src={staticFile(`audio/voice/${l.id}.flac`)} volume={o.voiceVolume} />
        </Sequence>
      ))}
      {sfx.map((s, i) => (
        <Sequence key={i} from={Math.max(0, sec(s.at))} durationInFrames={sec(s.name === "city" ? 9.5 : 2.8)} name={`SFX: ${s.name}`}>
          <Audio src={staticFile(`audio/sfx/${s.name}.flac`)} volume={o.sfxVolume * (s.gain ?? 1)} />
        </Sequence>
      ))}
    </>
  );
};
