"""Props de jugadores de NBA, NHL y NFL para el apartado «Props» del sitio (6-dic-2026, plan VIP).

Toma los mercados «Jugador · …» que ya calcula pronos-deportes/jugadores.py (vienen en dashboard_datos/mercados.json,
con su línea, la probabilidad de más y de menos, la tasa típica y la proyección) y les pega los últimos 10 juegos
de cada jugador (deportes_data/JUG_<LIGA>.csv) para que la página dibuje la racha contra la línea.
Salida: una fila por jugador con sus props y su bitácora; los combinados (P+R+A, etc.) los suma la página.
"""
import csv, re
from pathlib import Path

# estadística del mercado -> columnas del CSV que la forman
STATS = {
    "nba": {"pts": ["pts"], "reb": ["reb"], "ast": ["ast"], "tpm": ["tpm"], "stl": ["stl"], "blk": ["blk"],
            "pra": ["pts", "reb", "ast"], "pr": ["pts", "reb"], "pa": ["pts", "ast"], "ra": ["reb", "ast"], "sb": ["stl", "blk"]},
    "nhl": {"g": ["g"], "a": ["a"], "p": ["p"], "sog": ["sog"], "bks": ["bks"]},
    "nfl": {"pyd": ["pyd"], "cmp": ["cmp"], "att": ["att"], "ptd": ["ptd"], "ryd": ["ryd"], "car": ["car"],
            "rec": ["rec"], "recyd": ["recyd"], "td": ["rtd", "rectd"]},
}
BASE = {"nba": ["pts", "reb", "ast", "tpm", "stl", "blk"], "nhl": ["g", "a", "p", "sog", "bks"],
        "nfl": ["pyd", "cmp", "att", "ptd", "ryd", "car", "rec", "recyd", "rtd", "rectd"]}
N_LOG = 10
RX = re.compile(r"^(?P<jug>.+?) \((?P<eq>[^,()]+)(?:, (?P<estado>[^()]+))?\)")
RX_PROY = re.compile(r"(?:proy|prom)\. ([\d.]+)")


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def bitacoras(datos: Path, quienes):
    """Últimos N juegos de cada (liga, pid) pedido: fechas, rival y las columnas base."""
    out = {}
    for liga in ("nba", "nhl", "nfl"):
        pids = {pid for (lg, pid) in quienes if lg == liga}
        p = datos / f"JUG_{liga.upper()}.csv"
        if not pids or not p.exists():
            continue
        filas = {}
        with p.open(encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                pid = r.get("pid", "")
                if pid not in pids:
                    continue
                if liga == "nba" and not (_f(r.get("min")) or 0) > 0:
                    continue  # no jugó
                orden = r.get("date") or f"{r.get('season', '')}-{int(_f(r.get('week')) or 0):02d}"
                filas.setdefault(pid, []).append((orden, r))
        for pid, rs in filas.items():
            rs.sort(key=lambda x: x[0])
            ult = [r for _, r in rs[-N_LOG:]]
            out[(liga, pid)] = {"f": [(r.get("date") or f"S{r.get('week')}")[5:] if r.get("date") else f"S{r.get('week')}" for r in ult],
                                "rival": [r.get("opp", "") for r in ult],
                                **{k: [_f(r.get(k)) for r in ult] for k in BASE[liga]}}
    return out


def construir(mercados, juegos_por_id, datos: Path):
    """mercados: filas de dashboard_datos/mercados.json; juegos_por_id: juegos por jugar ya filtrados."""
    jug = {}
    for m in mercados:
        sel = m.get("sel") or ""
        if "|jp:" not in sel or m["id"] not in juegos_por_id:
            continue
        try:
            liga, pid, stat, linea, lado = sel.split("|jp:")[1].split(":")
        except ValueError:
            continue
        k = (m["id"], liga, pid)
        if k not in jug:
            mm = RX.match(m["mercado"])
            if not mm:
                continue
            jug[k] = {"id": m["id"], "liga": liga.upper(), "pid": pid, "jugador": mm["jug"], "equipo": mm["eq"],
                      "estado": mm["estado"], "props": {}}
        p = jug[k]["props"].setdefault((stat, linea), {"stat": stat, "grupo": m["grupo"].replace("Jugador · ", ""),
                                                        "linea": _f(linea)})
        if lado == "O":
            p.update({"p_mas": m["prob"], "base": m.get("base"), "cuota_mas": m.get("cuota")})
            px = RX_PROY.search(m["mercado"])
            if px:
                p["proy"] = _f(px.group(1))
        else:
            p.update({"p_menos": m["prob"], "cuota_menos": m.get("cuota")})
    logs = bitacoras(datos, {(liga.lower(), pid) for (_, liga, pid) in jug})
    out = []
    for (gid, liga, pid), j in jug.items():
        props = [p for p in j["props"].values() if p.get("p_mas") is not None]
        if not props:
            continue
        g = juegos_por_id[gid]
        out.append({**{k: v for k, v in j.items() if k != "props"}, "fecha": g["fecha"], "hora": g["hora"],
                    "partido": f"{g['visitante']} @ {g['local']}",
                    "props": sorted(props, key=lambda p: list(STATS[liga]).index(p["stat"]) if p["stat"] in STATS[liga] else 99),
                    "log": logs.get((liga, pid))})
    out.sort(key=lambda j: (j["fecha"], j["hora"] or "", j["partido"], j["equipo"], j["jugador"]))
    return {"stats": {lg: v for lg, v in STATS.items()}, "jugadores": out}
