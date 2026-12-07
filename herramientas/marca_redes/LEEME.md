# PixelPicksMx · identidad para redes (dic 2026)

Marca: P de píxeles (crema con el punto amarillo), Pixi de piezas redondeadas, letra **Outfit** (títulos y texto) y **Silkscreen** (solo lemas cortos en mayúsculas), paleta original: noche `#0d0b26`, crema `#f4f2e9`, oro `#fac131` → naranja `#f59b2b` con sombra ladrillo `#7a2a12`, sello MX naranja `#fd9320` sobre `#3b1206`.

## Qué subir en cada red

| Pieza | Archivo | X | Instagram | TikTok |
|---|---|---|---|---|
| Foto de perfil | `avatar_p.png` (1080×1080) | ✔ | ✔ | — |
| Foto de perfil alterna | `avatar_pixi.png` (1080×1080) | — | — | ✔ (Pixi se reconoce mejor en tamaño chico) |
| Encabezado | `x_encabezado.png` (1500×500) | ✔ | — | — |
| Historias destacadas | `ig_destacada_*.png` (1080×1920): picks, parlay, resultados, analisis, hola (Info) | — | ✔ | — |
| Portada de video vertical | `portada_video.png` (1080×1920) | — | Reels | ✔ |
| Publicación fija | `ig_post_presentacion.png` (1080×1350) | ✔ (fijado) | ✔ (fijado) | — |

Zonas seguras: en X la foto de perfil tapa la esquina inferior izquierda del encabezado (ahí no hay texto). En la portada de video, arriba 250 px, abajo 420 px y a la derecha 160 px quedan libres para la interfaz de TikTok/Reels. En las destacadas, Instagram solo muestra el círculo central.

## Bios

- **X (160):** Pronósticos con datos, no corazonadas. ⚽🏀🏈🏒⚾ Parlay del día y resultados de ayer, con su probabilidad. Lecturas, no garantías. +18
- **Instagram (150):** Picks con datos, no corazonadas 📊 / Parlay del día ⚽🏀🏈🏒⚾ / Al día siguiente, cómo nos fue / +18 · juega con responsabilidad
- **TikTok (80):** Picks con datos, no corazonadas 📊 Parlay diario y resultados. +18

## Regenerar

`python3 generar.py && node render.js` (Playwright). Las fuentes son OFL (Outfit, Silkscreen) y van en esta carpeta.

Nota: las imágenes diarias de `x_diario` todavía usan las letras de la marca anterior (Chakra Petch, Jersey 15, Press Start 2P).
