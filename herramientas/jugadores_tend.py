"""Tendencias de jugadores de fútbol para el sitio (14-dic-2026).

Para las ligas con temporada en curso, de la ficha pública de cada partido de ESPN (`summary`) se toma por jugador:
goles, tiros, tiros a portería, faltas cometidas, amarillas y rojas. Con eso:
- rachas vigentes por jugador, contadas sobre los partidos que jugó (titular o de cambio);
- totales de la temporada actual por jugador (desde el primer partido de la temporada de su liga en los CSV).

Caché por partido en <datos>/espn_cache/<slug>/jug_tend/<evento>.json (no se vuelve a bajar) y la lista de partidos
de cada liga y año en <datos>/espn_cache/<slug>/tend_ids<año>.json (se renueva si tiene más de 6 horas). Sin red,
se usa lo que haya en caché.
"""
from __future__ import annotations

import json
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SB = "https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={y}&limit=1000"
SUM = "https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/summary?event={e}"
UA = {"User-Agent": "Mozilla/5.0 pronos-sitio"}
FRESCO = 6 * 3600
MAX_NUEVOS = 4000          # tope de fichas nuevas por corrida (la primera vez baja la temporada completa)
MIN_PJ = 5                 # partidos jugados para salir en la tabla de temporada
POR_LIGA = 10              # jugadores por liga en cada racha

# (código, título, condición sobre el partido del jugador, valor a mostrar, racha mínima)
RACHAS = [
    ("goles", "Anotando gol", lambda p: p["g"] >= 1, lambda p: p["g"], 2),
    ("tiros", "2 o más tiros por partido", lambda p: p["sh"] >= 2, lambda p: p["sh"], 3),
    ("tiros_puerta", "Con tiro a portería", lambda p: p["sot"] >= 1, lambda p: p["sot"], 3),
    ("faltas", "2 o más faltas cometidas", lambda p: p["fc"] >= 2, lambda p: p["fc"], 3),
    ("tarjetas", "Con tarjeta amarilla", lambda p: p["yc"] >= 1, lambda p: p["yc"], 2),
    ("rojas", "Con tarjeta roja", lambda p: p["rc"] >= 1, lambda p: p["rc"], 1),
]


def _get(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def _ids(slug, año, carpeta: Path, actual: bool):
    p = carpeta / f"tend_ids{año}.json"
    if p.exists() and (not actual or time.time() - p.stat().st_mtime < FRESCO):
        return json.loads(p.read_text(encoding="utf-8"))
    try:
        evs = _get(SB.format(slug=slug, y=año), 60).get("events", [])
    except Exception:
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else []
    out = []
    for e in evs:
        try:
            c = e["competitions"][0]
            if c["status"]["type"].get("completed"):
                out.append({"eid": e["id"], "fecha": e["date"][:10]})
        except (KeyError, IndexError):
            continue
    carpeta.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out), encoding="utf-8")
    return out


def _stat(pl, nombre):
    for s in pl.get("stats", []):
        if s.get("name") == nombre:
            try:
                return int(float(s.get("value") or 0))
            except (TypeError, ValueError):
                return 0
    return 0


def _ficha(slug, eid, carpeta: Path):
    """[{pid, jugador, equipo, casa, rival, g, sh, sot, fc, yc, rc}] de los que jugaron; None si no se pudo bajar."""
    p = carpeta / f"{eid}.json"
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    try:
        j = _get(SUM.format(slug=slug, e=eid))
    except Exception:
        return None
    ros = j.get("rosters", [])
    nombres = {r.get("homeAway"): (r.get("team") or {}).get("displayName") for r in ros}
    filas = []
    for r in ros:
        lado = r.get("homeAway")
        for pl in r.get("roster", []):
            if not (pl.get("starter") or pl.get("subbedIn")):
                continue
            a = pl.get("athlete", {})
            filas.append({"pid": str(a.get("id")), "jugador": a.get("displayName"), "equipo": nombres.get(lado),
                          "casa": lado == "home", "rival": nombres.get("away" if lado == "home" else "home"),
                          "g": _stat(pl, "totalGoals"), "sh": _stat(pl, "totalShots"), "sot": _stat(pl, "shotsOnTarget"),
                          "fc": _stat(pl, "foulsCommitted"), "yc": _stat(pl, "yellowCards"), "rc": _stat(pl, "redCards")})
    carpeta.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(filas, ensure_ascii=False), encoding="utf-8")   # vacío también: ESPN sin alineación
    return filas


def construir(datos: Path, inicio_temporada: dict, etiqueta: dict, slugs: dict, hoy_año: int):
    """inicio_temporada: {código de liga: 'AAAA-MM-DD'} de las ligas con temporada en curso.
    etiqueta: {código: nombre para el sitio}. slugs: {código: slug de ESPN}. Devuelve el bloque `jugadores`."""
    partidos = []   # (código, slug, eid, fecha)
    for cod, desde in inicio_temporada.items():
        slug = slugs.get(cod)
        if not slug:
            continue
        carpeta = datos / "espn_cache" / slug
        for y in range(int(desde[:4]), hoy_año + 1):
            for x in _ids(slug, y, carpeta, y == hoy_año):
                if x["fecha"] >= desde:
                    partidos.append((cod, slug, x["eid"], x["fecha"]))
    partidos = sorted(set(partidos), key=lambda x: x[3])
    faltan = [x for x in partidos if not (datos / "espn_cache" / x[1] / "jug_tend" / f"{x[2]}.json").exists()]
    if faltan:
        faltan = faltan[-MAX_NUEVOS:]
        with ThreadPoolExecutor(8) as ex:
            list(ex.map(lambda x: _ficha(x[1], x[2], datos / "espn_cache" / x[1] / "jug_tend"), faltan))
    # nombres de equipo como en los CSV (y en el resto del sitio): names.json va de CSV a ESPN
    mapas = {}
    for cod, slug in slugs.items():
        p = datos / "espn_cache" / slug / "names.json"
        try:
            mapas[cod] = {v: k for k, v in json.loads(p.read_text(encoding="utf-8")).items()} if p.exists() else {}
        except ValueError:
            mapas[cod] = {}
    por_jug = {}
    n_fichas = 0
    for cod, slug, eid, fecha in partidos:
        p = datos / "espn_cache" / slug / "jug_tend" / f"{eid}.json"
        if not p.exists():
            continue
        filas = json.loads(p.read_text(encoding="utf-8"))
        if filas:
            n_fichas += 1
        m = mapas.get(cod, {})
        for f in filas:
            f = dict(f, fecha=fecha, liga=etiqueta[cod], equipo=m.get(f["equipo"], f["equipo"]),
                     rival=m.get(f["rival"], f["rival"]))
            por_jug.setdefault((cod, f["pid"]), []).append(f)
    rachas = {c: [] for c, *_ in RACHAS}
    temporada = []
    for (cod, pid), ps in por_jug.items():
        ps.sort(key=lambda p: p["fecha"])
        ult = ps[-1]
        for c, _, cond, val, minimo in RACHAS:
            n = 0
            for p in reversed(ps):
                if not cond(p):
                    break
                n += 1
            if n >= minimo:
                rachas[c].append({"jugador": ult["jugador"], "equipo": ult["equipo"], "liga": ult["liga"], "n": n,
                                  "vals": [{"v": str(val(p)), "rival": p["rival"], "casa": p["casa"]}
                                           for p in ps[-min(n, 8):][::-1]]})
        if len(ps) >= MIN_PJ:
            temporada.append([ult["jugador"], ult["equipo"], ult["liga"], len(ps),
                              *(sum(p[k] for p in ps) for k in ("g", "sh", "sot", "fc", "yc", "rc"))])
    for c in rachas:
        rachas[c].sort(key=lambda x: (-x["n"], x["jugador"]))
        cuenta = {}
        sale = []
        for x in rachas[c]:
            cuenta[x["liga"]] = cuenta.get(x["liga"], 0) + 1
            if cuenta[x["liga"]] <= POR_LIGA:
                sale.append(x)
        rachas[c] = sale
    print(f"tendencias de jugadores: {n_fichas} partidos con ficha, {len(temporada)} jugadores con {MIN_PJ}+ partidos")
    return {
        "rachas": [{"codigo": c, "titulo": t, "jugadores": rachas[c]} for c, t, *_ in RACHAS],
        # filas como listas para que el archivo pese menos (≈ 9 mil jugadores)
        "campos": ["jugador", "equipo", "liga", "pj", "g", "sh", "sot", "fc", "yc", "rc"],
        "temporada": sorted(temporada, key=lambda x: (x[2], -x[4], x[0])),
    }
