import type { FC } from "react";
import { Composition, Folder } from "remotion";
import { DEFAULT_PROPS, type FilmProps } from "./components/FilmOptions";
import { BrandReel } from "./compositions/BrandReel";
import { MainFilm } from "./compositions/MainFilm";
import { PerformanceAd } from "./compositions/PerformanceAd";
import { RecruitingReel } from "./compositions/RecruitingReel";
import "./styles/fonts";
import { FPS, sec } from "./styles/theme";

const FILMS: { name: string; seconds: number; component: FC<FilmProps> }[] = [
  { name: "Main", seconds: 75, component: MainFilm },
  { name: "Recruiting", seconds: 20, component: RecruitingReel },
  { name: "Brand", seconds: 30, component: BrandReel },
  { name: "Performance", seconds: 15, component: PerformanceAd },
];

export const Root: FC = () => (
  <>
    {FILMS.map(({ name, seconds, component }) => (
      <Folder key={name} name={name}>
        <Composition id={`${name}-9x16`} component={component} durationInFrames={sec(seconds)} fps={FPS} width={1080} height={1920} defaultProps={DEFAULT_PROPS} />
        <Composition id={`${name}-16x9`} component={component} durationInFrames={sec(seconds)} fps={FPS} width={1920} height={1080} defaultProps={DEFAULT_PROPS} />
      </Folder>
    ))}
  </>
);
