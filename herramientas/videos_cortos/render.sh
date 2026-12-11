#!/usr/bin/env bash
# Graba un video de escenas HTML (1080x1920, 30 fps) y lo convierte a MP4.
# Uso: bash herramientas/videos_cortos/render.sh <archivo.html>   -> <archivo>.mp4 junto al HTML
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
HTML="$(realpath "$1")"; MP4="${HTML%.html}.mp4"; CUADROS="$(mktemp -d)"
node "$AQUI/grabar.js" "$HTML" "$CUADROS" 30
ffmpeg -loglevel error -y -framerate 30 -i "$CUADROS/%05d.jpg" -c:v libx264 -pix_fmt yuv420p -crf 18 -preset medium -movflags +faststart "$MP4"
rm -rf "$CUADROS"
echo "$MP4"
