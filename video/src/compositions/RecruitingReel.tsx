import { Sequence } from "remotion";
import { EndCard } from "../components/EndCard";
import type { FilmProps } from "../components/FilmOptions";
import { Headline } from "../components/Headline";
import { ShotSequence } from "../components/ShotSequence";
import { sec, useLayout } from "../styles/theme";
import { Film } from "./Film";

/** 20 s – Ehrgeiz, Entwicklung, Einstieg */
export const RecruitingReel: React.FC<FilmProps> = (options) => {
  const { portrait } = useLayout();
  return (
    <Film
      options={options}
      music="recruiting-20"
      voice="recruiting"
      sfx={[{ name: "impact", at: 0, gain: 0.7 }, { name: "whoosh", at: 3.5, gain: 0.6 }, { name: "door", at: 4, gain: 0.7 }, { name: "whoosh", at: 7.5, gain: 0.5 }, { name: "steps", at: 12, gain: 0.5 }]}
    >
      <Sequence durationInFrames={sec(14.5)}>
        <ShotSequence
          duration={14.5}
          shots={[
            { id: "stairs", at: 0, move: { from: 1.0, to: 1.12 } },
            { id: "door", at: 4, enter: "light", move: { from: 1.0, to: 1.08 } },
            { id: "street", at: 6, move: { from: 1.02, to: 1.08 } },
            { id: "training", at: 8, enter: "push" },
            { id: "lead_support", at: 10 },
            { id: "team_walk", at: 12, enter: "push", move: { from: 1.04, to: 1.16 }, dim: 0.7 },
          ]}
        />
        <Headline lines={portrait ? ["Mehr als", "nur ein Job?"] : ["Mehr als nur ein Job?"]} from={0.15} to={3.8} y={8} stagger={0.6} />
        <Headline lines={["Dein Weg.", "Dein Einsatz."]} from={12.1} to={14.4} y={-22} stagger={0.7} />
      </Sequence>
      <Sequence from={sec(15)}>
        <EndCard claimAt={0.8} ctaAt={1.5} cta="STARTE BEI ERLEN." button="Jetzt bewerben" note="Selbstständige Vertriebspartner (m/w/d)" />
      </Sequence>
    </Film>
  );
};
