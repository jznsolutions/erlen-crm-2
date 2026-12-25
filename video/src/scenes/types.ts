/** Jede Szene kennt nur ihre eigene Dauer (Sekunden) – ihre Position im Film steht in src/data/timeline.ts */
export type SceneProps = { duration: number };
/** So lange läuft eine Szene unter dem Übergang der nächsten weiter (Frames) */
export const SCENE_TAIL = 24;
