import { AbsoluteFill } from "remotion";
import { FilmLook } from "../components/Atmosphere";
import { Captions } from "../components/Captions";
import { FilmOptions, type FilmProps } from "../components/FilmOptions";
import { Soundtrack, type SfxCue } from "../components/Soundtrack";
import { voiceTrack, type VoiceTrack } from "../data/voice";
import { COLORS } from "../styles/theme";

/** Gemeinsamer Rahmen aller Fassungen: Bild, Filmlook, Untertitel, Ton */
export const Film: React.FC<{ options: FilmProps; music: string; voice: VoiceTrack; sfx: SfxCue[]; children: React.ReactNode }> = ({ options, music, voice, sfx, children }) => {
  const lines = voiceTrack(voice);
  return (
    <FilmOptions value={options}>
      <AbsoluteFill style={{ backgroundColor: COLORS.black }}>
        {children}
        <FilmLook />
        {options.captions ? <Captions lines={lines} /> : null}
        <Soundtrack music={music} voice={lines} sfx={sfx} />
      </AbsoluteFill>
    </FilmOptions>
  );
};
