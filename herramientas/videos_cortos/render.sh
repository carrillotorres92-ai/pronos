#!/usr/bin/env bash
# Graba un video de escenas HTML (1080x1920, 30 fps) y lo convierte a MP4.
# Si existe <archivo>.wav (narración), se agrega como audio AAC.
# Uso: bash herramientas/videos_cortos/render.sh <archivo.html>   -> <archivo>.mp4 junto al HTML
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
HTML="$(realpath "$1")"; MP4="${HTML%.html}.mp4"; WAV="${HTML%.html}.wav"; CUADROS="$(mktemp -d)"
node "$AQUI/grabar.js" "$HTML" "$CUADROS" 30
AUDIO=(); MAPA=()
if [ -f "$WAV" ]; then AUDIO=(-i "$WAV" -c:a aac -b:a 160k -shortest); fi
ffmpeg -loglevel error -y -framerate 30 -i "$CUADROS/%05d.jpg" "${AUDIO[@]:0:2}" -c:v libx264 -pix_fmt yuv420p -crf 18 -preset medium "${AUDIO[@]:2}" -movflags +faststart "$MP4"
rm -rf "$CUADROS"
echo "$MP4"
