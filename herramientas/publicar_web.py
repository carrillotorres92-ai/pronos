"""Puente entre Claude Code y el sitio de suscripción.

Lee lo que ya genera la skill futbol-predictor (datos/dashboard/*.json), arma archivos ligeros para la web,
calcula los 3 parlays del día (riesgo bajo, medio y alto) y:

  --demo   los escribe en web/public/datos-demo/ para probar el sitio en local, sin cuentas.
  --subir  los sube al bucket privado "datos" de Supabase:
             datos/web/*.json         (solo los leen suscriptores, por la política RLS)
             datos/privado/parlays.json (solo lo lee la función prueba-parlay)
           Necesita las variables de entorno SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. La llave nunca va en
           el código ni en el sitio.

Uso:  python publicar_web.py --demo
      python publicar_web.py --subir
"""
import argparse, json, os, sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

DASH = Path(os.environ.get("FUTBOL_DATA_DIR", r"C:\Users\cesar\.claude\skills\futbol-predictor\datos")) / "dashboard"
WEB = Path(__file__).resolve().parents[1]
DEMO = WEB / "public" / "datos-demo"
MX = ZoneInfo("America/Mexico_City")
DIAS = 7  # horizonte de partidos que se publican
GRUPOS = {"Resultado", "Doble oportunidad", "Goles", "Ambos marcan", "Goles por equipo", "Hándicap",
          "Empate no válido", "Córners", "Tiros a puerta", "Amarillas", "1er tiempo"}
CAMPOS_PARTIDO = ["id", "liga", "jornada", "fecha", "hora", "local", "visitante", "p_local_aj", "p_empate_aj",
                  "p_visita_aj", "solo_modelo", "cuota_local", "cuota_empate", "cuota_visita", "goles_local",
                  "goles_visita", "over_2_5", "ambos_marcan", "cor_local", "cor_visita", "nota", "clasico"]
LIGAS_PRINCIPALES = {"Liga MX", "LaLiga", "Premier League", "Serie A", "Bundesliga", "Ligue 1", "Champions League"}


def leer(nombre):
    return json.loads((DASH / nombre).read_text(encoding="utf-8"))


def ahora():
    return datetime.now(MX)


def por_jugar(r, t):
    try:
        inicio = datetime.fromisoformat(f"{r['fecha']}T{r.get('hora') or '23:59'}").replace(tzinfo=MX)
    except ValueError:
        return False
    return t < inicio <= t + timedelta(days=DIAS)


def redondear(v):
    return round(v, 4) if isinstance(v, float) else v


def armar_parlay(nombre, riesgo, candidatas, n=5):
    usados, legs = set(), []
    for s in candidatas:
        if s["id"] in usados:
            continue
        usados.add(s["id"])
        legs.append({"partido": s["partido"], "liga": s["liga"], "fecha": s["fecha"], "hora": s["hora"],
                     "seleccion": s["mercado"], "prob": round(s["prob"], 4), "momio_justo": round(1 / s["prob"], 2),
                     "cuota": s.get("cuota")})
        if len(legs) == n:
            break
    if len(legs) < 3:
        return None
    p = 1.0
    for l in legs:
        p *= l["prob"]
    return {"nombre": nombre, "riesgo": riesgo, "selecciones": legs, "prob": round(p, 4), "momio_justo": round(1 / p, 2)}


def parlays(mercados, ids_validos, t):
    """Tres combinaciones de 5 selecciones, una por partido, de lo que empieza en las próximas 36 horas.
    Prefiere las ligas principales. Bajo: doble oportunidad del favorito (≥ 80%). Medio: gana el favorito (60–85%).
    Alto: gana el favorito en partidos parejos (45–62%)."""
    limite = t + timedelta(hours=36)
    cerca = [m for m in mercados if m["id"] in ids_validos
             and datetime.fromisoformat(f"{m['fecha']}T{m.get('hora') or '23:59'}").replace(tzinfo=MX) <= limite]
    orden = lambda s: (s["liga"] not in LIGAS_PRINCIPALES, -s["prob"])
    gana = [m for m in cerca if m["grupo"] == "Resultado" and m["mercado"].startswith("Gana ")]
    doble = [m for m in cerca if m["grupo"] == "Doble oportunidad" and m["mercado"].endswith(" o empate")]
    out = [
        armar_parlay("Riesgo bajo", "bajo", sorted([m for m in doble if m["prob"] >= 0.80], key=orden)),
        armar_parlay("Riesgo medio", "medio", sorted([m for m in gana if 0.60 <= m["prob"] <= 0.85], key=orden)),
        armar_parlay("Riesgo alto", "alto", sorted([m for m in gana if 0.45 <= m["prob"] < 0.62], key=orden)),
    ]
    return [x for x in out if x]


def construir():
    t = ahora()
    partidos = [r for r in leer("partidos.json") if por_jugar(r, t)]
    ids = {r["id"] for r in partidos}
    partidos = [{k: redondear(r.get(k)) for k in CAMPOS_PARTIDO} for r in sorted(partidos, key=lambda r: (r["fecha"], r["hora"] or ""))]
    mercados_todos = leer("mercados.json")
    mercados = [{k: redondear(m.get(k)) for k in ("id", "grupo", "mercado", "prob", "cuota_justa", "cuota")}
                for m in mercados_todos if m["id"] in ids and m["grupo"] in GRUPOS]
    pls = parlays(mercados_todos, ids, t)
    hoy = t.date().isoformat()
    meta = {"actualizado": t.isoformat(timespec="minutes"), "partidos": len(partidos), "desde": hoy}
    archivos = {
        "web/meta.json": meta,
        "web/partidos.json": partidos,
        "web/mercados.json": mercados,
        "web/parlays.json": {"fecha": hoy, "parlays": pls},
        "web/rendimiento.json": leer("rendimiento.json"),
        "web/resultados.json": leer("dia.json"),
        "privado/parlays.json": {"fecha": hoy, "parlays": pls},
    }
    if (DASH / "analisis.json").exists():
        # sin textos sobre cuándo se actualiza: el sitio no habla de horarios ni del dashboard
        archivos["web/analisis.json"] = [r for r in leer("analisis.json") if not (r.get("tipo") == "clave" and "ctualiza" in (r.get("texto") or ""))]
    return archivos


def escribir_demo(archivos):
    for ruta, datos in archivos.items():
        if ruta.startswith("privado/"):
            ruta = "web/prueba-parlays.json"  # en local la prueba lee esta copia
        destino = DEMO / Path(ruta).name
        destino.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  {destino.name:24} {destino.stat().st_size:>9,} bytes")


def subir(archivos):
    import requests
    url, llave = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not llave:
        sys.exit("Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.")
    for ruta, datos in archivos.items():
        cuerpo = json.dumps(datos, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        r = requests.post(f"{url.rstrip('/')}/storage/v1/object/datos/{ruta}", data=cuerpo, timeout=60,
                          headers={"Authorization": f"Bearer {llave}", "apikey": llave, "Content-Type": "application/json",
                                   "x-upsert": "true", "Cache-Control": "max-age=60"})
        estado = "ok" if r.ok else f"ERROR {r.status_code}: {r.text[:200]}"
        print(f"  {ruta:26} {len(cuerpo):>9,} bytes  {estado}")
        if not r.ok:
            sys.exit(1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--subir", action="store_true")
    a = ap.parse_args()
    if not (a.demo or a.subir):
        ap.error("usa --demo, --subir o ambos")
    arch = construir()
    print(f"{arch['web/meta.json']['partidos']} partidos, {len(arch['web/parlays.json']['parlays'])} parlays")
    if a.demo:
        escribir_demo(arch)
    if a.subir:
        subir(arch)
