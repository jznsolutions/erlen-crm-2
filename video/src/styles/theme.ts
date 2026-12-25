import { useVideoConfig } from "remotion";

export const FPS = 30;
export const sec = (s: number) => Math.round(s * FPS);

export const COLORS = {
  navy: "#101827",
  black: "#08090C",
  white: "#FFFFFF",
  gold: "#C6A76B",
  goldLight: "#EBD6A8",
} as const;

export const FONT = "Montserrat Film, Montserrat, sans-serif";

/** Alle Maße hängen an diesem Hook – beide Formate laufen über dieselben Komponenten. */
export const useLayout = () => {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  return {
    width,
    height,
    portrait,
    /** Kinobalken (2.35:1) nur im Querformat */
    bar: portrait ? 0 : Math.round((height - width / 2.35) / 2),
    margin: portrait ? 84 : 150,
    headline: portrait ? 92 : 96,
    /** Schlagworte füllen die Breite */
    word: portrait ? 122 : 190,
    caption: portrait ? 46 : 34,
    /** Unterkante der Untertitel – im Hochformat über der Bedienleiste von Reels/TikTok */
    captionBottom: portrait ? 430 : 48,
    logo: portrait ? 760 : 820,
  };
};
