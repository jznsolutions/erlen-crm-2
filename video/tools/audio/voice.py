"""Erzeugt bzw. übernimmt die deutsche Sprecherspur.

  python voice.py --model <pfad/de_DE-….onnx>      synthetische Stimme (Piper) für alle Zeilen
  python voice.py --recordings <ordner>            eigene Aufnahmen <id>.wav / .mp3 / .m4a übernehmen

Beides landet einheitlich bearbeitet in public/audio/voice/<id>.flac; die gemessenen Längen
stehen danach in src/data/voice-durations.json und steuern Untertitel und Musikabsenkung."""
import argparse, json, os, subprocess, sys, tempfile, wave

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public/audio/voice")
# Aussprachehilfen nur für die synthetische Stimme
SAY = {"ERLEN. Built for More.": "Erlen. [[ bˈɪlt fɔː mˈoːɐ ]].", "ERLEN": "Erlen", "Coaching": "[[ kˈoːtʃɪŋ ]]"}
# Stille kappen, Rumpeln weg, Wärme und Präsenz, Kompression, einheitliche Lautheit
CHAIN = ("silenceremove=start_periods=1:start_threshold=-58dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-58dB:start_silence=0.08,areverse,"
         "highpass=f=75,equalizer=f=160:t=q:w=1:g=2.5,equalizer=f=3200:t=q:w=1.2:g=2.5,equalizer=f=7000:t=q:w=2:g=-1.5,"
         "acompressor=threshold=-22dB:ratio=3:attack=8:release=140:makeup=2,aecho=0.9:0.35:23|41:0.10|0.06,"
         "loudnorm=I=-17:TP=-2:LRA=7,aresample=48000")

p = argparse.ArgumentParser()
p.add_argument("--model")
p.add_argument("--recordings")
p.add_argument("--length-scale", type=float, default=1.32, help="größer = langsamer")
a = p.parse_args()
if not (a.model or a.recordings):
    sys.exit(__doc__)

lines = {}
for track in json.load(open(os.path.join(ROOT, "src/data/voiceover.json"))).values():
    for l in track:
        assert lines.setdefault(l["id"], l["text"]) == l["text"], f"{l['id']} hat zwei verschiedene Texte"

os.makedirs(OUT, exist_ok=True)
dur = {}
if a.model:
    try:
        from piper_tts import PiperVoice, SynthesisConfig
    except ImportError:
        from piper import PiperVoice, SynthesisConfig
    voice = PiperVoice.load(a.model)
for i, text in lines.items():
    dst = os.path.join(OUT, i + ".flac")
    with tempfile.TemporaryDirectory() as tmp:
        if a.model:
            for k, v in SAY.items():
                text = text.replace(k, v)
            src = os.path.join(tmp, "x.wav")
            with wave.open(src, "wb") as w:
                voice.synthesize_wav(text, w, syn_config=SynthesisConfig(length_scale=a.length_scale, noise_scale=0.5, noise_w_scale=0.6))
        else:
            src = next((f for e in ("wav", "mp3", "m4a") if os.path.exists(f := os.path.join(a.recordings, f"{i}.{e}"))), None)
            if not src:
                print("FEHLT", i, text)
                continue
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-af", CHAIN, "-ac", "1", "-sample_fmt", "s16", dst], check=True)
    dur[i] = round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dst])), 3)
    print(f"{i:4} {dur[i]:5.2f} s  {lines[i]}")
json.dump(dur, open(os.path.join(ROOT, "src/data/voice-durations.json"), "w"), indent=1)
