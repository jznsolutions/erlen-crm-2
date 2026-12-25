import raw from "./voiceover.json";
import durations from "./voice-durations.json";

/** caption: false blendet den Untertitel aus, wenn derselbe Satz schon als Headline im Bild steht */
export type VoiceLine = { id: string; at: number; text: string; caption?: boolean; duration: number; hasAudio: boolean };
export type VoiceTrack = keyof typeof raw;

const measured = durations as Record<string, number>;

/** Sprechzeilen mit gemessener Länge (npm run voice). Ohne Aufnahme wird sie aus der Textlänge geschätzt. */
export const voiceTrack = (track: VoiceTrack): VoiceLine[] =>
  raw[track].map((l) => ({ ...l, duration: measured[l.id] ?? 0.4 + l.text.length * 0.062, hasAudio: l.id in measured }));
