"""Datos diarios para el libro mejores_pronosticos.xlsx (13-dic-2026, a pedido del usuario).

Es la versión conectada del libro «mejores_pronosticos_2026-12-11.xlsx»: las mismas selecciones (mejores por
mercado, según la probabilidad del modelo), pero en una sola tabla plana que Power Query lee desde el bucket
público de Supabase, en una ruta con un sufijo difícil de adivinar (no se anuncia en el sitio). publicar_web.py la
sube en cada corrida, así que el libro se actualiza solo al abrirlo.

Reglas (las del libro original):
  - partidos de hoy a 3 días adelante (hora de México) que aún no empiezan al publicar
  - se quitan selecciones triviales (más de 97 % o hándicap +2.5) y las de menos de 50 %
  - top 15 por mercado en fútbol, 25 por mercado de jugadores de fútbol y 10 por mercado en los demás deportes
  - valor = prob × momio casa − 1 (positivo = la casa paga más que el momio justo)
Las filas de la hoja «Con valor» repiten selecciones de las otras hojas, ordenadas por prob × momio.
La columna «clave» (hoja|grupo|orden) es la que buscan las fórmulas del libro. La columna «hoja» dice en qué hoja del libro original iba cada fila (Fútbol, Fútbol jugadores, NBA, NHL, ...).
"""
import json, os, re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

HERR = Path(__file__).resolve().parent
FUT = Path(os.environ.get("FUTBOL_DATA_DIR", HERR.parents[1] / "pronos-fut" / "datos")) / "dashboard"
USA = Path(os.environ.get("DEPORTES_DIR", HERR.parents[1] / "pronos-deportes" / "dashboard_datos"))
RUTA = "publico/mejores_9d41b7e2c05a8f63/datos.json"
MX = ZoneInfo("America/Mexico_City")
DIAS = 3
TOP = {"Fútbol": 15, "Fútbol jugadores": 25}
TOP_OTROS = 10
TOP_VALOR = 100
COLUMNAS = ["clave", "hoja", "grupo", "orden", "fecha", "hora", "liga", "partido", "mercado", "seleccion", "prob",
            "momio_justo", "momio_casa", "valor", "con_valor", "recomendada", "alta_confianza", "actualizado"]


def _leer(carpeta):
    """mercados.json trae todo; mercados_N.json son trozos del mismo contenido (se usan solo si falta el completo)."""
    archivos = [carpeta / "mercados.json"] if (carpeta / "mercados.json").exists() else sorted(carpeta.glob("mercados_*.json"))
    vistos, filas = set(), []
    for f in archivos:
        for m in json.loads(f.read_text(encoding="utf-8")):
            if m.get("sel") not in vistos:
                vistos.add(m.get("sel"))
                filas.append(m)
    return filas


def grupo_jugador(texto):
    """«Mbappé: 2 o más tiros (si es titular)» → «2 o más tiros»; «Mbappé anota» → «Anota gol»."""
    t = texto.replace(" (si es titular)", "")
    return re.sub(r"^[^:]+: ", "", t) if ":" in t else ("Anota gol" if t.endswith(" anota") else t)


def _hora(m):
    if m.get("hora"):
        return m["hora"]
    if m.get("inicio"):
        return datetime.fromisoformat(m["inicio"].replace("Z", "+00:00")).astimezone(MX).strftime("%H:%M")
    return ""


def tabla(ahora=None):
    ahora = ahora or datetime.now(MX)
    hoy, hh = ahora.strftime("%Y-%m-%d"), ahora.strftime("%H:%M")
    fin = (ahora + timedelta(days=DIAS)).strftime("%Y-%m-%d")
    meses = "ene feb mar abr may jun jul ago sep oct nov dic".split()
    sello = f"{ahora.day} {meses[ahora.month - 1]} {ahora.year}, {ahora:%H:%M}"  # texto, para que Excel no lo vuelva número
    grupos = {}
    for origen, filas in (("fut", _leer(FUT)), ("usa", _leer(USA))):
        for m in filas:
            p, fecha, hora = m.get("prob"), m.get("fecha"), _hora(m)
            if p is None or p < 0.5 or p > 0.97 or re.search(r"[+]2\.5$", m.get("mercado", "")):
                continue
            if not fecha or not (hoy <= fecha <= fin) or (fecha == hoy and (hora or "99") <= hh):
                continue
            if origen == "fut" and m.get("grupo") == "Jugadores":
                hoja = "Fútbol jugadores"
                grupo = grupo_jugador(m["mercado"])
            else:
                hoja = "Fútbol" if origen == "fut" else m.get("liga", "")
                grupo = m.get("grupo", "")
            grupos.setdefault((hoja, grupo), []).append((m, hora))
    out = []
    todos = [t for L in grupos.values() for t in L]
    valor = sorted((t for t in todos if t[0].get("cuota") and t[0]["prob"] * t[0]["cuota"] > 1),
                   key=lambda t: -(t[0]["prob"] * t[0]["cuota"]))
    secciones = [((h, g), sorted(L, key=lambda t: -t[0]["prob"])[:TOP.get(h, TOP_OTROS)])
                 for (h, g), L in sorted(grupos.items())]
    secciones.append((("Con valor", "Selecciones donde el momio de la casa paga más que el justo"), valor[:TOP_VALOR]))
    for (hoja, grupo), L in secciones:
        for i, (m, hora) in enumerate(L, 1):
            c = m.get("cuota")
            v = round(m["prob"] * c - 1, 3) if c else None
            out.append({
                "clave": f"{hoja}|{grupo}|{i}", "hoja": hoja, "grupo": grupo, "orden": i, "fecha": m["fecha"], "hora": hora,
                "liga": m.get("liga"), "partido": m.get("partido"), "mercado": m.get("grupo"),
                "seleccion": m.get("mercado"), "prob": m["prob"],
                "momio_justo": m.get("cuota_justa") or round(1 / m["prob"], 2), "momio_casa": c, "valor": v,
                "con_valor": "sí" if v is not None and v > 0 else "",
                "recomendada": "sí" if m.get("recomendada") else "",
                "alta_confianza": "sí" if m.get("alta_confianza") else "", "actualizado": sello})
    return out


def construir():
    t = tabla()
    print(f"Mejores pronósticos (Excel): {len(t)} filas, {sum(1 for r in t if r['con_valor'])} con valor")
    return {RUTA: t}


if __name__ == "__main__":
    t = tabla()
    from collections import Counter
    print(len(t), Counter(r["hoja"] for r in t))
    for r in t[:3]:
        print(r)
