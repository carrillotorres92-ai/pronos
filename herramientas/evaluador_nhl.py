"""Datos diarios para el libro evaluador_nhl.xlsx (12-dic-2026, a pedido del usuario).

La hoja «Datos» del libro se llena con Power Query desde un JSON que este script arma y publicar_web.py sube al
bucket público de Supabase, en una ruta con un sufijo difícil de adivinar (no se anuncia en el sitio). La hoja
«Evaluación» toma de «Datos» lo que antes se capturaba a mano: momios, descanso, gira, PDO y % de tiros de los
últimos 10 juegos, y ya jugado el juego, el marcador y el momio de cierre.

Las filas solo se agregan al final y nunca se quitan ni se reordenan, para que lo que el usuario captura a mano en
«Evaluación» (porteros, bajas, ajuste, momio tomado, notas) siga en el renglón de su juego. Lo previo al juego se
congela cuando empieza el juego. Se guarda en herramientas/evaluador_nhl_hist.json.

Definiciones (las mismas del estudio con el que se midieron los ajustes del evaluador):
  descanso   días sin jugar antes del juego (0 = jugó ayer)
  gira V     juegos seguidos que el visitante lleva fuera de casa antes de este
  PDO        100 × (% de tiro + % de atajadas) en sus últimos 10 juegos, con tiros a puerta y goles de JUG_NHL.csv
  % tiros    tiros a puerta a favor / (a favor + en contra) en esos 10 juegos, × 100
  momios     línea del día de ESPN (DraftKings) en la última corrida antes del juego; cierre = línea de cierre
"""
import csv, json, os
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

HERR = Path(__file__).resolve().parent
USA = Path(os.environ.get("DEPORTES_DIR", HERR.parents[1] / "pronos-deportes" / "dashboard_datos"))
DATOS = Path(os.environ.get("DEPORTES_DATA_DIR", USA.parent / "_datos"))
HIST = HERR / "evaluador_nhl_hist.json"
RUTA = "publico/evaluador_nhl_7f3c9a2e5b41d6c8/datos.json"
INICIO = "2026-12-12"   # primer día que se llena
DIAS_ADELANTE = 1       # hoy y mañana (hora de México)
MX = ZoneInfo("America/Mexico_City")
COLUMNAS = ["id", "fecha", "hora", "local", "visitante", "momio_local", "momio_visita", "descanso_local",
            "descanso_visita", "gira_visita", "pdo_local", "pdo_visita", "pct_tiros_local", "pct_tiros_visita",
            "goles_local", "goles_visita", "ganador", "cierre_local", "cierre_visita", "estado"]
PREVIO = COLUMNAS[5:14]


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def _nombres():
    with open(DATOS / "NHL_equipos.csv", encoding="utf-8") as f:
        return {r["abr"]: r["nombre"] for r in csv.DictReader(f)}


def _calendario():
    with open(DATOS / "NHL.csv", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f)]


def _tiros():
    """{equipo: [(fecha, goles, tiros, goles en contra, tiros en contra), ...]} por juego, en orden."""
    por = defaultdict(lambda: [0, 0])
    rival = {}
    with open(DATOS / "JUG_NHL.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            k = (r["gid"], r["date"], r["team"])
            por[k][0] += int(float(r["g"] or 0))
            por[k][1] += int(float(r["sog"] or 0))
            rival[k] = r["opp"]
    out = defaultdict(list)
    for (gid, d, t), (g, s) in por.items():
        o = por.get((gid, d, rival[(gid, d, t)]))
        if o:
            out[t].append((d, g, s, o[0], o[1]))
    for t in out:
        out[t].sort()
    return out


def _ultimos10(tiros, equipo, fecha):
    u = [x for x in tiros.get(equipo, []) if x[0] < fecha][-10:]
    if len(u) < 10:
        return None, None
    g, s, ga, sa = (sum(x[i] for x in u) for i in range(1, 5))
    if not s or not sa:
        return None, None
    return round(100 * (g / s + 1 - ga / sa), 1), round(100 * s / (s + sa), 1)


def _descanso_gira(cal, equipo, fecha):
    # con el calendario completo, no solo lo ya jugado: el juego de hoy cuenta para el descanso de mañana
    previos = [r for r in cal if r["date"] < fecha and equipo in (r["home"], r["away"])]
    if not previos:
        return None, None
    ult = date.fromisoformat(previos[-1]["date"])
    desc = (date.fromisoformat(fecha) - ult).days - 1
    gira = 0
    for r in reversed(previos):
        if r["away"] != equipo:
            break
        gira += 1
    return desc, gira


def _inicios():
    """{id: (fecha MX, hora MX, inicio UTC, momio local, momio visita)} de juegos.json."""
    p = USA / "juegos.json"
    out = {}
    for j in (json.loads(p.read_text(encoding="utf-8")) if p.exists() else []):
        if j.get("liga") != "NHL":
            continue
        ml = (_num(j.get("ml_local")), _num(j.get("ml_visita")))
        if not j.get("inicio"):  # a veces ESPN no trae la hora: se usa solo el momio
            out[j["id"]] = (j.get("fecha"), j.get("hora"), None, *ml)
            continue
        ini = datetime.fromisoformat(j["inicio"].replace("Z", "+00:00"))
        loc = ini.astimezone(MX)
        out[j["id"]] = (loc.date().isoformat(), loc.strftime("%H:%M"), ini, *ml)
    return out


def actualizar(ahora=None):
    ahora = ahora or datetime.now(timezone.utc)
    hoy = ahora.astimezone(MX).date()
    hasta = (hoy + timedelta(days=DIAS_ADELANTE)).isoformat()
    nombres, cal, tiros, ini = _nombres(), _calendario(), _tiros(), _inicios()
    cal.sort(key=lambda r: r["date"])
    hist = json.loads(HIST.read_text(encoding="utf-8")) if HIST.exists() else []
    por_id = {r["id"]: r for r in hist}
    for r in cal:
        if not (INICIO <= r["date"] <= hasta):
            continue
        gid = f"nhl-{r['date'].replace('-', '')}-{r['away']}-{r['home']}".lower()
        fila = por_id.get(gid)
        if fila is None:
            fila = {c: None for c in COLUMNAS}
            fila.update(id=gid, fecha=r["date"], local=nombres.get(r["home"], r["home"]),
                        visitante=nombres.get(r["away"], r["away"]), estado="Por jugar")
            hist.append(fila)
            por_id[gid] = fila
        jugado = r["hp"] != "" and r["ap"] != ""
        i = ini.get(gid)
        if i and i[0]:
            fila["fecha"], fila["hora"] = i[0], i[1] or fila["hora"]
        empezo = jugado or (i and i[2] and ahora >= i[2]) or r["date"] < hoy.isoformat()
        if not empezo or fila.get("pdo_local") is None and fila.get("descanso_local") is None:
            # previo al juego: se recalcula hasta que empieza (y una vez si se agregó ya empezado)
            dl, _ = _descanso_gira(cal, r["home"], r["date"])
            dv, gv = _descanso_gira(cal, r["away"], r["date"])
            pl, sl = _ultimos10(tiros, r["home"], r["date"])
            pv, sv = _ultimos10(tiros, r["away"], r["date"])
            fila.update(descanso_local=dl, descanso_visita=dv, gira_visita=gv, pdo_local=pl, pdo_visita=pv,
                        pct_tiros_local=sl, pct_tiros_visita=sv)
            if i and i[3] is not None and i[4] is not None and not jugado:
                fila["momio_local"], fila["momio_visita"] = i[3], i[4]
        if jugado:
            hp, ap = int(float(r["hp"])), int(float(r["ap"]))
            fila.update(goles_local=hp, goles_visita=ap, ganador=fila["local"] if hp > ap else fila["visitante"],
                        cierre_local=_num(r["ml_home"]), cierre_visita=_num(r["ml_away"]), estado="Final")
        elif empezo:
            fila["estado"] = "En juego"
    HIST.write_text(json.dumps(hist, ensure_ascii=False, indent=0), encoding="utf-8")
    return hist


def construir():
    hist = actualizar()
    print(f"Evaluador NHL: {len(hist)} juegos en la hoja Datos "
          f"({sum(1 for r in hist if r['estado'] == 'Final')} finales)")
    return {RUTA: [{c: r.get(c) for c in COLUMNAS} for r in hist]}


if __name__ == "__main__":
    for r in construir()[RUTA][-8:]:
        print(r)
