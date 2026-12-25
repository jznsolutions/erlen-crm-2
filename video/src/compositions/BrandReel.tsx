import { Sequence } from "remotion";
import { EndCard } from "../components/EndCard";
import type { FilmProps } from "../components/FilmOptions";
import { Headline, PowerWords } from "../components/Headline";
import { ShotSequence } from "../components/ShotSequence";
import { sec, useLayout } from "../styles/theme";
import { Film } from "./Film";

/** 30 s – Marke, Vision, Teamkultur */
export const BrandReel: React.FC<FilmProps> = (options) => {
  const { portrait } = useLayout();
  return (
    <Film
      options={options}
      music="brand-30"
      voice="brand"
      sfx={[{ name: "city", at: 0, gain: 0.6 }, { name: "impact", at: 5, gain: 0.7 }, { name: "whoosh", at: 9.5, gain: 0.5 }, { name: "whoosh", at: 13.5, gain: 0.6 }, { name: "steps", at: 14.2, gain: 0.5 }, { name: "impact", at: 20.5, gain: 0.7 }, { name: "impact", at: 21.5, gain: 0.8 }, { name: "impact", at: 22.5, gain: 0.9 }]}
    >
      <Sequence durationInFrames={sec(23.5)}>
        <ShotSequence
          duration={23.5}
          shots={[
            { id: "skyline", at: 0, enter: "black", move: { from: 1.0, to: 1.08 } },
            { id: "rooftop", at: 5, enter: "dissolve", move: { from: 1.0, to: 1.08 } },
            { id: "meeting", at: 8, enter: "dissolve" },
            { id: "coaching", at: 10, enter: "push" },
            { id: "prep", at: 12 },
            { id: "team_track", at: 14, enter: "light" },
            { id: "training", at: 16.5, enter: "dissolve" },
            { id: "team_walk", at: 18.5, enter: "push", move: { from: 1.04, to: 1.14 } },
            { id: "stairs", at: 20.5, move: { from: 1.02, to: 1.08 } },
            { id: "city_night", at: 21.5, move: { from: 1.04, to: 1.1 } },
            { id: "rooftop", at: 22.5, offset: 2.6, move: { from: 1.08, to: 1.14 } },
          ]}
        />
        <Headline lines={portrait ? ["Chancen", "entstehen,", "wo Menschen", "handeln."] : ["Chancen entstehen,", "wo Menschen handeln."]} from={0.7} to={4.8} y={-8} size={portrait ? 84 : undefined} />
        <PowerWords words={["VISION.", "CHARAKTER.", "TEAM."]} from={20.5} each={1} />
      </Sequence>
      <Sequence from={sec(24)}>
        <EndCard claimAt={1.2} ctaAt={2.6} cta="LERNE UNS KENNEN." button="Mehr über ERLEN" />
      </Sequence>
    </Film>
  );
};
