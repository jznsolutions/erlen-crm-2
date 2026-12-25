import { Sequence } from "remotion";
import type { FilmProps } from "../components/FilmOptions";
import { MAIN_SCENES, MAIN_SFX } from "../data/timeline";
import { SCENE_TAIL } from "../scenes/types";
import { sec } from "../styles/theme";
import { Film } from "./Film";

export const MainFilm: React.FC<FilmProps> = (options) => (
  <Film options={options} music="main-75" voice="main" sfx={MAIN_SFX}>
    {MAIN_SCENES.map(({ name, start, end, tail, component: Scene }) => (
      <Sequence key={name} name={name} from={sec(start)} durationInFrames={sec(end - start) + (tail ? SCENE_TAIL : 0)}>
        <Scene duration={end - start} />
      </Sequence>
    ))}
  </Film>
);
