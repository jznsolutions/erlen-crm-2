#!/usr/bin/env bash
# Stützbilder → flüssige 30-fps-Clips (Bewegungsinterpolation, sanfter Lichthof, leichte Schärfung)
#   encode.sh <bilderordner> <video/public/videos/placeholder> [shot ...]
set -euo pipefail
src=$1; out=$2; shift 2
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
[ $# -gt 0 ] || set -- $(ls "$src")
for s in "$@"; do
  fps=$(sed -nE "s/.*\"$s\": \(\w+, [0-9.]+, ([0-9]+)\).*/\1/p" "$here/shots.py")
  ffmpeg -loglevel error -y -framerate "$fps" -i "$src/$s/%04d.jpg" -filter_complex "
    [0]minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none,scale=1440:1440:flags=lanczos,format=gbrp,split[a][b];
    [b]curves=all='0/0 0.55/0 1/0.8',gblur=sigma=26[g];
    [a][g]blend=all_mode=screen:all_opacity=0.55,unsharp=5:5:0.5,format=yuv420p" \
    -c:v libx264 -preset slow -crf 19 -g 15 -movflags +faststart -an "$out/$s.mp4"
  echo "$s $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/$s.mp4") s"
done
