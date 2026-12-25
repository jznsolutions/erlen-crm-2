import { Sequence } from "remotion";
import { EndCard } from "../components/EndCard";
import type { FilmProps } from "../components/FilmOptions";
import { Headline, PowerWords } from "../components/Headline";
import { ShotSequence } from "../components/ShotSequence";
import { sec, useLayout } from "../styles/theme";
import { Film } from "./Film";

/** 15 s – Hook in der ersten Sekunde, direkte Bewerbung */
export const PerformanceAd: React.FC<FilmProps> = (options) => {
  const { portrait } = useLayout();
  return (
    <Film
      options={options}
      music="performance-15"
      voice="performance"
      sfx={[{ name: "impact", at: 0 }, { name: "whoosh", at: 2.5, gain: 0.7 }, { name: "keys", at: 4, gain: 0.5 }, { name: "whoosh", at: 5.5, gain: 0.5 }, { name: "impact", at: 8.5, gain: 0.7 }, { name: "impact", at: 9.5, gain: 0.9 }]}
    >
      <Sequence durationInFrames={sec(10.5)}>
        <ShotSequence
          duration={10.5}
          shots={[
            { id: "team_walk", at: 0, move: { from: 1.18, to: 1.04 } },
            { id: "suit", at: 3, enter: "push" },
            { id: "key", at: 4 },
            { id: "door", at: 5 },
            { id: "haustuer", at: 6.5, enter: "light", move: { from: 1.04, to: 1.12 } },
            { id: "stairs", at: 8.5 },
            { id: "rooftop", at: 9.5, offset: 2, move: { from: 1.06, to: 1.12 } },
          ]}
        />
        <Headline lines={portrait ? ["Wie weit", "willst du", "kommen?"] : ["Wie weit", "willst du kommen?"]} gold={portrait ? "kommen?" : "willst du kommen?"} from={0} to={2.9} y={-8} stagger={0.3} size={portrait ? 120 : 112} />
        <PowerWords words={["EINSATZ.", "ENTWICKLUNG."]} from={8.5} each={1} />
      </Sequence>
      <Sequence from={sec(11)}>
        <EndCard claimAt={0.5} ctaAt={0.7} cta="BEWIRB DICH JETZT." button="Jetzt bewerben" note="Selbstständige Vertriebspartner (m/w/d)" />
      </Sequence>
    </Film>
  );
};
