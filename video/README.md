# ERLEN – Brand & Recruiting Campaign

Remotion-Projekt (React + TypeScript) für den ERLEN-Imagefilm und drei Kurzfassungen. Eigenständig, vom CRM im selben Repository unabhängig.

| Fassung | Länge | Kompositionen |
|---|---|---|
| Hauptfilm | 75 s | `Main-9x16`, `Main-16x9` |
| Recruiting Reel | 20 s | `Recruiting-9x16`, `Recruiting-16x9` |
| Brand Reel | 30 s | `Brand-9x16`, `Brand-16x9` |
| Performance Ad | 15 s | `Performance-9x16`, `Performance-16x9` |

Alle Fassungen: 30 fps, H.264, 1080 × 1920 bzw. 1920 × 1080, Ton −14 LUFS.

## Befehle

```bash
cd video && npm install
npm run studio                    # Vorschau im Browser, Regler für Lautstärken und Untertitel
npm run render                    # alle acht Fassungen nach output/
npm run render -- Main-9x16       # nur eine
npm run render -- Main-16x9 --labels --scale=0.5   # Abnahmeversion, Platzhalter im Bild beschriftet
npm run qa                        # technische Prüfung der Exporte und der Sprecherspur
```

Zum Rendern muss `ffmpeg` installiert sein.

## Was wo geändert wird

| Änderung | Datei |
|---|---|
| Eigenes Video einsetzen | als `public/videos/final/<id>.mp4` ablegen, wird automatisch benutzt (Liste: [ASSETS.md](ASSETS.md)) |
| Schnittfolge und Kamerabewegung einer Szene | `src/scenes/Scene1…6.tsx` |
| Szenenzeiten, Geräusche | `src/data/timeline.ts` |
| Bildausschnitt, Belichtung je Motiv | `src/data/shots.ts` |
| Sprechertext und Einsatzzeiten (auch Untertitel) | `src/data/voiceover.json` |
| Texte und CTA der Kurzfassungen | `src/compositions/*.tsx` |
| Farben, Schrift, Größen, Sicherheitsabstände | `src/styles/theme.ts` |

Ordner: `scenes` Szenen des Hauptfilms · `components` Bild, Typografie, Logo, Untertitel, Ton · `animations` Kurven und Übergänge · `styles` Marke · `compositions` Fassungen · `data` Inhalte · `tools` 3D-Szenen, Musik, Stimme, Export, Prüfung.

## Ton

- **Musik und Geräusche** sind Eigenkompositionen, vollständig synthetisiert in `tools/audio/synth.py` (keine Samples). Neu erzeugen: `npm run music` (Python mit numpy, scipy). Schnitte und Akzente liegen auf derselben Zählzeit; wer Szenenzeiten verschiebt, passt dort `compose(...)` mit an.
- **Sprecher** ist derzeit eine synthetische Stimme. Eigene Aufnahme einsetzen: je Zeile eine Datei `<id>.wav` (IDs in `voiceover.json`), dann `python3 tools/audio/voice.py --recordings <ordner>`. Bearbeitung, Untertitelzeiten und Musikabsenkung folgen automatisch.

## 3D-Platzhalter neu rendern

Python 3.13 mit `bpy`: `python tools/plates/render.py <ordner> [shot …]`, danach `tools/plates/encode.sh <ordner> public/videos/placeholder [shot …]`. Dauert rund 10 Sekunden pro Bild auf 4 CPU-Kernen.
