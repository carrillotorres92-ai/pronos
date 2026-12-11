# Videos cortos (TikTok, Reels, Shorts)

Videos verticales de 1080×1920 a 30 fps, animados con datos del modelo y con la identidad de PixelPicksMX
(fuentes Jersey 15, Press Start 2P y Chakra Petch; Pixi). No usan clips de partidos (derechos de autor).

## Cómo funciona
- `base.css`: estilos y animaciones compartidas (escenas, barras, contadores, chips).
- `motor.js`: cada `<section class="sc" data-s="inicio" data-dur="duración">` es una escena; dentro, `.an`
  con `data-d` (retraso) anima la entrada y `[data-count]` hace contadores. `render(t)` deja el cuadro exacto del
  segundo `t`, así la grabación es cuadro por cuadro y no depende de la velocidad de la máquina.
- `grabar.js` + `render.sh`: graban con Playwright y convierten con ffmpeg.

## Series
| Serie | Cómo se genera |
|---|---|
| Lluvia de goles | `python3 herramientas/videos_cortos/lluvia_goles.py [desde] [hasta]` y luego `bash herramientas/videos_cortos/render.sh herramientas/videos_cortos/salida/<desde>/lluvia_goles.html` |
| Dato curioso | Plantilla de ejemplo en `plantillas/dato_remontadas.html` (remontadas al descanso, 7,086 partidos 2023 a 2026). Cada dato nuevo se calcula de los CSV de `pronos-fut/datos` y se escribe a mano en una copia de la plantilla. |

## Reglas del guion (skill short-form-video-script)
- 25 a 35 s; gancho en los primeros 3 s con el número o marcador más fuerte, sin logo ni intro.
- Algo cambia en pantalla cada 2 a 4 s; se entiende sin sonido (todo el texto en pantalla).
- Una sola pregunta al final que regresa al inicio (loop). Nada de "dale like".
- Solo datos verificables de nuestras bases; nada de rumores. Pie: "no son garantías · +18".
- El audio en tendencia se agrega al subir, dentro de la app.

`salida/` no se sube al repositorio (videos pesados).
