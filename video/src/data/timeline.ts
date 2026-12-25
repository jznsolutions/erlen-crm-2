import type { FC } from "react";
import type { SfxCue } from "../components/Soundtrack";
import { Scene1World } from "../scenes/Scene1World";
import { Scene2Decision } from "../scenes/Scene2Decision";
import { Scene3Brand } from "../scenes/Scene3Brand";
import { Scene4Opportunity } from "../scenes/Scene4Opportunity";
import { Scene5Vision } from "../scenes/Scene5Vision";
import { Scene6Call } from "../scenes/Scene6Call";
import type { SceneProps } from "../scenes/types";

/** Ablauf des Hauptfilms in Sekunden. Die Musik hat ihre Akzente genau auf diesen Zeiten. */
export const MAIN_SCENES: { name: string; start: number; end: number; tail: boolean; component: FC<SceneProps> }[] = [
  { name: "1 The World Doesn't Wait", start: 0, end: 8, tail: true, component: Scene1World },
  { name: "2 The Decision", start: 8, end: 19, tail: true, component: Scene2Decision },
  { name: "3 The Brand", start: 19, end: 34, tail: true, component: Scene3Brand },
  { name: "4 The Opportunity", start: 34, end: 49, tail: true, component: Scene4Opportunity },
  // endet 0,5 s früher in Schwarz: Atempause vor dem Logo-Schlag
  { name: "5 The Vision", start: 49, end: 63.5, tail: false, component: Scene5Vision },
  { name: "6 The Call", start: 64, end: 75, tail: false, component: Scene6Call },
];

export const MAIN_SFX: SfxCue[] = [
  { name: "city", at: 0, gain: 0.7 },
  { name: "step-single", at: 5.2, gain: 0.5 },
  { name: "step-single", at: 6.6, gain: 0.5 },
  { name: "cloth", at: 8.9 },
  { name: "step-single", at: 11.6, gain: 1.2 },
  { name: "keys", at: 12.6, gain: 0.7 },
  { name: "door", at: 14.5 },
  { name: "whoosh", at: 16.0, gain: 0.6 },
  { name: "steps", at: 17.0, gain: 0.6 },
  { name: "impact", at: 19.1, gain: 0.8 },
  { name: "whoosh", at: 24.0, gain: 0.5 },
  { name: "steps", at: 29.6, gain: 0.45 },
  { name: "whoosh", at: 31.0, gain: 0.5 },
  { name: "whoosh", at: 33.5, gain: 0.6 },
  { name: "whoosh", at: 45.5, gain: 0.45 },
  { name: "whoosh", at: 48.5, gain: 0.7 },
  { name: "whoosh", at: 52.0, gain: 0.5 },
  { name: "impact", at: 59.5, gain: 0.7 },
  { name: "impact", at: 60.5, gain: 0.7 },
  { name: "impact", at: 61.5, gain: 0.8 },
  { name: "impact", at: 62.5, gain: 0.9 },
];
