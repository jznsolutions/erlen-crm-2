/**
 * Zentrale Bildliste. Ein echter Clip ersetzt den Platzhalter automatisch, sobald er als
 *   public/videos/final/<id>.mp4      (beide Formate)
 *   public/videos/final/<id>-9x16.mp4 (nur Hochformat, optional)
 * abgelegt wird. Am Code muss dafür nichts geändert werden.
 */
export type ShotDef = {
  title: string;
  /** Platzhalterdatei in public/ */
  file: string;
  /** placeholder = 3D-Szene, stock = lizenziertes Stockmaterial, erlen = eigenes Material */
  kind: "placeholder" | "stock" | "erlen";
  /** Länge des Clips in Sekunden (0 = Standbild) */
  length: number;
  /** Bildschwerpunkt in Prozent (Hochformat / Querformat) */
  focus?: { portrait?: string; landscape?: string };
  /** Zusätzlicher Zuschnitt */
  crop?: { portrait?: number; landscape?: number };
  /** Belichtungskorrektur im Grading */
  exposure?: number;
};

const ph = (id: string, title: string, length: number, more: Partial<ShotDef> = {}): ShotDef => ({
  title,
  file: `videos/placeholder/${id}.mp4`,
  kind: "placeholder",
  length,
  ...more,
});

const stock = (file: string, title: string, length: number, more: Partial<ShotDef> = {}): ShotDef => ({ title, file, kind: "stock", length, ...more });

export const SHOTS = {
  city_night: stock("videos/stock/city_night.mp4", "Großstadt bei Nacht, Drohnenflug", 7, { focus: { portrait: "52% 50%", landscape: "50% 40%" }, exposure: 1.55 }),
  city_rain: ph("city_rain", "Person geht nachts durch die nasse Stadt", 4.4, { focus: { landscape: "50% 64%" } }),
  suit: stock("videos/stock/suit.mp4", "Close-up: Weste und Anzug werden angezogen", 6, { focus: { portrait: "40% 50%", landscape: "50% 40%" }, exposure: 1 }),
  shoes: ph("shoes", "Close-up: Schuhe betreten den Boden", 2.5, { focus: { portrait: "10% 60%", landscape: "50% 78%" }, exposure: 1.7 }),
  key: ph("key", "Close-up: Autoschlüssel", 2.2),
  door: ph("door", "Tür öffnet sich, Person tritt ins Licht", 3.1, { focus: { landscape: "50% 58%" } }),
  team_walk: ph("team_walk", "Team macht sich auf den Weg (frontal)", 3.5, { focus: { landscape: "50% 58%" } }),
  meeting: ph("meeting", "Teammeeting am Abend", 3.7, { focus: { portrait: "50% 50%", landscape: "50% 48%" }, exposure: 1.2 }),
  prep: stock("images/stock-vorbereitung.jpg", "Gemeinsame Vorbereitung: Hände, Notizen", 0, { focus: { portrait: "46% 70%", landscape: "50% 62%" }, exposure: 0.72 }),
  coaching: ph("coaching", "Coaching am Board", 3.2, { focus: { landscape: "50% 62%" } }),
  street: ph("street", "Vertriebspartner im Außendienst, Wohnstraße", 3.9, { focus: { landscape: "50% 62%" } }),
  team_track: ph("team_track", "Team in Bewegung, seitliche Kamerafahrt", 3.5, { focus: { landscape: "50% 62%" } }),
  handshake: stock("videos/stock/handshake.mp4", "Kundenkommunikation: Händedruck", 7, { focus: { portrait: "53% 100%", landscape: "50% 100%" }, crop: { portrait: 1.12 }, exposure: 0.8 }),
  haustuer: {
    title: "Kundengespräch an der Haustür (vorhandenes ERLEN-Motiv)",
    file: "images/erlen-haustuer.jpg",
    kind: "erlen",
    length: 0,
    focus: { portrait: "51% 50%", landscape: "50% 38%" },
    exposure: 1.12,
  },
  doorstep: ph("doorstep", "Gespräch an der Haustür, Gegenlicht", 4.2, { focus: { portrait: "48% 50%", landscape: "50% 38%" } }),
  lead_support: ph("lead_support", "Teamleiter unterstützt am Tablet", 3.7, { focus: { landscape: "50% 52%" } }),
  training: ph("training", "Training im Seminarraum", 4.2, { focus: { portrait: "66% 50%", landscape: "50% 48%" } }),
  stairs: ph("stairs", "Aufstieg: Zwei Personen auf der Treppe", 3.9, { focus: { landscape: "50% 40%" }, exposure: 1.2 }),
  rooftop: ph("rooftop", "Team auf dem Dach, Blick über die Stadt", 5.2, { focus: { landscape: "50% 62%" } }),
  skyline: stock("videos/stock/skyline.mp4", "Skyline zur blauen Stunde, Drohnenflug", 9, { focus: { landscape: "50% 45%" }, exposure: 0.86 }),
} satisfies Record<string, ShotDef>;

export type ShotId = keyof typeof SHOTS;
