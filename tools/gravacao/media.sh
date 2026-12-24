#!/usr/bin/env bash
# Prepara o material da gravação a partir de filmes abertos (Blender Foundation, CC BY 3.0) e da voz do FLEURS (CC BY 4.0).
set -euo pipefail
repo=$1 src=$2 out=$3; mkdir -p "$src" "$out"; cd "$src"
[ -f sintel_trailer-1080p.mp4 ] || curl -sSfL --retry 4 -O https://download.blender.org/durian/trailer/sintel_trailer-1080p.mp4
if [ ! -f bbb_sunflower_1080p_60fps_normal.mp4 ]; then curl -sSfL --retry 4 -o b.zip https://download.blender.org/demo/movies/BBB/bbb_sunflower_1080p_60fps_normal.mp4.zip; if command -v unzip >/dev/null; then unzip -oq b.zip; else 7z x -y b.zip >/dev/null; fi; rm b.zip; fi
B=bbb_sunflower_1080p_60fps_normal.mp4
V="-c:v libx264 -preset veryfast -crf 18 -tune fastdecode -g 30 -pix_fmt yuv420p"; A="-c:a aac -b:a 160k -ar 48000 -ac 2"
cut() { ffmpeg -y -v error -ss "$1" -t "$2" -i $B -map 0:v:0 -map 0:a:0 -vf scale=1280:-2 $V $A "$out/$3.mp4" </dev/null; }
cut 95.5 6 coelho; cut 197 6 borboleta; cut 256.5 6 floresta
ffmpeg -y -v error -ss 36.2 -t 3.6 -i sintel_trailer-1080p.mp4 -vf "crop=1452:816,scale=1280:720,fps=60" -af volume=0.6 $V $A "$out/deserto.mp4" </dev/null
ffmpeg -y -v error -ss 12 -t 11.8 -i $B -i "$repo/tests/fixtures/frase.webm" -map 0:v:0 -map 1:a:0 -vf scale=1280:-2 -af "loudnorm=I=-16" -shortest $V $A "$out/narracao.mp4" </dev/null
ffmpeg -y -v error -f lavfi -i "color=c=0x00b140:s=1280x720:r=60:d=6" -loop 1 -t 6 -i "$repo/build/icon.png" \
  -filter_complex "[1]scale=420:420,format=rgba,rotate='0.18*sin(2*PI*t/2)':c=none:ow=560:oh=560[i];[0][i]overlay=x='(W-w)/2+190*sin(2*PI*t/3)':y='(H-h)/2-60*abs(sin(2*PI*t/1.5))'" $V "$out/logo-fundo-verde.mp4" </dev/null
ffmpeg -y -v error -ss 13 -t 24 -i $B -map 0:a:0 -c:a libmp3lame -b:a 192k "$out/musica.mp3" </dev/null
ls -la "$out"
