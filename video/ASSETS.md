# Asset-Liste

## Fehlendes Material: bitte drehen oder lizenzieren

Bis dahin laufen 3D-Szenen mit anonymen Silhouetten. Clip als `public/videos/final/<id>.mp4` ablegen, fertig. Optional `<id>-9x16.mp4` für einen eigenen Hochformat-Clip.

Vorgaben: mindestens 1920 × 1080 (besser 4K), 6 s oder länger, 50/60 fps für Zeitlupe, abends oder mit Gegenlicht, Hauptmotiv mittig (beide Formate schneiden aus demselben Bild). Von allen erkennbaren Personen wird eine schriftliche Einwilligung gebraucht.

| Priorität | id | Motiv | Szenen (Hauptfilm) |
|---|---|---|---|
| 1 | `team_walk` | Team geht auf die Kamera zu | 2, 5 |
| 1 | `rooftop` | Gruppenbild des Teams vor Stadt oder Horizont | 5 |
| 1 | `meeting` | Teammeeting am Tisch | 3 |
| 1 | `doorstep` | Gespräch an der Haustür | 4 |
| 2 | `coaching` | Coaching zu zweit am Board | 3 |
| 2 | `training` | Training mit Gruppe | 4 |
| 2 | `lead_support` | Teamleiter unterstützt, gemeinsamer Blick aufs Tablet | 4 |
| 2 | `street` | Zwei Vertriebspartner in einer Wohnstraße | 3 |
| 2 | `team_track` | Team in Bewegung, seitliche Fahrt | 3 |
| 3 | `shoes` | Schuhe betreten den Boden | 2, 5 |
| 3 | `key` | Autoschlüssel, Nahaufnahme | 2 |
| 3 | `door` | Tür öffnet sich, Person tritt ins Licht | 2 |
| 3 | `stairs` | Zwei Personen steigen eine Treppe hinauf | 5 |
| 3 | `city_rain` | Person geht nachts durch die Stadt | 1 |

Außerdem:

- **Sprecher:** professionelle deutsche Stimme, tief und ruhig. Text in `src/data/voiceover.json`.
- **Logo:** Original-Vektordatei (SVG, AI oder PDF).

## Verwendetes Material

| Material | Datei | Quelle | Lizenz |
|---|---|---|---|
| ERLEN-Logo | `public/logo/` | Nachzeichnung von `erlen-logo.png` (250 × 70 px) aus dem CRM | eigenes Material |
| Haustürgespräch | `public/images/erlen-haustuer.jpg` | `public/login-bg.jpg` aus dem CRM | Bildrechte und Herkunft bitte bestätigen |
| Großstadt bei Nacht | `public/videos/stock/city_night.mp4` | [Pexels 5868771](https://www.pexels.com/video/aerial-footage-of-a-city-at-night-5868771/) | Pexels License |
| Weste wird zugeknöpft | `public/videos/stock/suit.mp4` | [Pexels 6767028](https://www.pexels.com/video/man-buttoning-his-waistcoat-6767028/) | Pexels License |
| Skyline zur blauen Stunde | `public/videos/stock/skyline.mp4` | [Pexels 1826896](https://www.pexels.com/video/aerial-shot-of-city-1826896/) | Pexels License |
| Händedruck | `public/videos/stock/handshake.mp4` | [Pexels 7841873](https://www.pexels.com/video/men-shaking-hands-7841873/) | Pexels License |
| Hände, Notizen | `public/images/stock-vorbereitung.jpg` | Unsplash, `photo-1517048676732-d65bc937f952` (images.unsplash.com) | Unsplash License |
| 3D-Szenen | `public/videos/placeholder/` | eigene Erstellung, `tools/plates/` | eigenes Material |
| Musik, Geräusche | `public/audio/music`, `sfx` | eigene Komposition, `tools/audio/synth.py` | eigenes Material |
| Stimme | `public/audio/voice/` | Piper-Stimme [„Thorsten“ (high)](https://huggingface.co/rhasspy/piper-voices) | Datensatz CC0 |
| Schrift Montserrat | `public/fonts/` | Fontsource | SIL Open Font License |

Die Lizenzbedingungen auf den Seiten von Pexels und Unsplash vor bezahlter Werbung noch einmal prüfen. Die Skylines zeigen New York und Chicago.

**Remotion:** kostenlos für Einzelpersonen und Unternehmen bis drei Mitarbeiter, darüber ist eine [Unternehmenslizenz](https://www.remotion.dev/license) nötig.
