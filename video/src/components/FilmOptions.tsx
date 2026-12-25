import { createContext, useContext } from "react";

export type FilmProps = {
  /** Deutsche Untertitel zum Sprechertext */
  captions: boolean;
  /** Kennzeichnet 3D-Platzhalter sichtbar im Bild (Abnahmeversion) */
  placeholderLabels: boolean;
  musicVolume: number;
  voiceVolume: number;
  sfxVolume: number;
};

export const DEFAULT_PROPS: FilmProps = { captions: true, placeholderLabels: false, musicVolume: 0.62, voiceVolume: 1, sfxVolume: 0.5 };

const Ctx = createContext<FilmProps>(DEFAULT_PROPS);
export const FilmOptions = Ctx.Provider;
export const useFilmOptions = () => useContext(Ctx);
