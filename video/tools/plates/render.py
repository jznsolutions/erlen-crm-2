"""Rendert 3D-Platzhalter:  python render.py <ausgabeordner> [--still|--fps N] [--size N] [shot ...]"""
import sys, os, time, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from shots import SHOTS

p = argparse.ArgumentParser()
p.add_argument("out")
p.add_argument("shots", nargs="*")
p.add_argument("--still", type=float, default=None, help="nur ein Bild bei t (0..1)")
p.add_argument("--fps", type=int, default=0, help="überschreibt die Stützbilder pro Sekunde aus shots.py")
p.add_argument("--size", type=int, default=900)
p.add_argument("--samples", type=int, default=7)
a = p.parse_args()
for name in a.shots or SHOTS:
    build, sec, fps = SHOTS[name]
    t0 = time.time()
    up = build()
    s = bpy.context.scene
    s.render.resolution_x = s.render.resolution_y = a.size
    s.render.resolution_percentage = 100
    s.cycles.samples = a.samples
    s.cycles.denoising_quality, s.cycles.denoising_prefilter = "FAST", "FAST"
    s.render.image_settings.file_format = "JPEG"
    s.render.image_settings.quality = 96
    n = 1 if a.still is not None else round(sec * (a.fps or fps)) + 1
    for i in range(n):
        f = os.path.join(a.out, f"{name}.jpg") if a.still is not None else os.path.join(a.out, name, f"{i:04d}.jpg")
        if a.still is None and os.path.exists(f):
            continue
        up(a.still if a.still is not None else i / (n - 1))
        s.render.filepath = f
        bpy.ops.render.render(write_still=True)
    print(f"DONE {name} {n} Bilder {time.time() - t0:.1f}s", flush=True)
