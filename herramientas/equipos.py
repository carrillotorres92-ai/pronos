"""Forma de equipos y tendencias de fútbol para el sitio (6-dic-2026).

- equipos(): para cada equipo de los partidos por jugar, sus últimos 5 partidos (todas las competiciones que
  tenemos) y su temporada actual contra la anterior en su liga: puntos, goles, +2.5, ambos anotan, córners y
  amarillas por partido.
- tendencias(): rachas vigentes (victorias, sin perder, sin ganar, derrotas, +2.5, ambos anotan, portería a cero,
  sin anotar, primer gol, tarjeta roja, amarillas y córners del partido) y porcentajes de la temporada por equipo,
  de las ligas con temporada en curso. El primer gol y las rojas salen de ESPN (eventos_espn.py).

Lee los CSV históricos de la carpeta de datos del modelo de fútbol (los mismos que usa el modelo); no baja nada.
"""
import csv
import sys
from datetime import date, timedelta
from pathlib import Path

LABEL = {"MEX": "Liga MX", "SP1": "LaLiga", "E0": "Premier League", "I1": "Serie A", "D1": "Bundesliga",
         "F1": "Ligue 1", "N1": "Eredivisie", "P1": "Primeira Liga", "UCL": "Champions League", "UEL": "Europa League",
         "UECL": "Conference League", "USA": "MLS", "SAU": "Saudi Pro League", "BRA": "Brasileirão",
         "ARG": "Liga Profesional Argentina", "CDR": "Copa del Rey", "CRB": "Carabao Cup", "CIT": "Copa Italia", "FAC": "FA Cup", "SCC": "Copa de Escocia", "E1": "Championship", "E2": "League One", "E3": "League Two", "UNL": "Liga de Naciones UEFA",
         "CNL": "Liga de Naciones Concacaf", "T1": "Superliga de Turquía", "AUT": "Bundesliga de Austria", "G1": "Superliga de Grecia", "DNK": "Superliga de Dinamarca",
         "B1": "Primera División de Bélgica", "D2": "2. Bundesliga", "NOR": "Eliteserien", "SP2": "Segunda División", "N2": "Eerste Divisie"}
COPAS = {"UCL", "UEL", "UECL", "CDR", "CRB", "CIT", "FAC", "SCC", "UNL", "CNL"}
LIGAS = [k for k in LABEL if k not in COPAS]          # ligas con tabla: temporada y tendencias
ACTIVA_DIAS = 45                                       # liga con partidos en los últimos 45 días = temporada en curso
MIN_PJ = 5                                             # mínimo de partidos para salir en los porcentajes


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def cargar(datos: Path):
    """Todos los partidos jugados de las ligas y copas del sitio, ordenados por fecha."""
    filas, vistos = [], set()
    for cod in LABEL:
        p = datos / f"{cod}.csv"
        if not p.exists():
            continue
        with p.open(encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                hg, ag = _f(r.get("hg")), _f(r.get("ag"))
                if hg is None or ag is None or not r.get("date"):
                    continue
                # los CSV de copas traen también los partidos de liga de sus equipos: la competición real
                # es la columna «league», y cada partido entra una sola vez
                liga = r.get("league") or cod
                k = (r["date"][:10], r["home"], r["away"])
                if liga not in LABEL or k in vistos:
                    continue
                vistos.add(k)
                filas.append({"fecha": r["date"][:10], "liga": liga, "temporada": str(r.get("season") or ""),
                              "local": r["home"], "visita": r["away"], "gl": int(hg), "gv": int(ag),
                              "cl": _f(r.get("h_corners")), "cv": _f(r.get("a_corners")),
                              "al": _f(r.get("h_yellow")), "av": _f(r.get("a_yellow"))})
    filas.sort(key=lambda r: r["fecha"])
    return filas


def _vista(r, eq):
    """El partido desde el punto de vista de `eq`."""
    loc = r["local"] == eq
    gf, gc = (r["gl"], r["gv"]) if loc else (r["gv"], r["gl"])
    cf, cc = (r["cl"], r["cv"]) if loc else (r["cv"], r["cl"])
    af, ac = (r["al"], r["av"]) if loc else (r["av"], r["al"])
    pg = r.get("pg")
    return {"pg": None if pg is None else (pg == ("L" if loc else "V")), "pg0": pg == "",
            "rojas": None if r.get("rl") is None else r["rl"] + r["rv"],
            "cor": None if cf is None or cc is None else int(cf + cc),
            "ama": None if af is None or ac is None else int(af + ac),"fecha": r["fecha"], "liga": r["liga"], "temporada": r["temporada"], "casa": loc,
            "rival": r["visita"] if loc else r["local"], "gf": gf, "gc": gc,
            "res": "V" if gf > gc else "E" if gf == gc else "D", "cf": cf, "cc": cc, "af": af, "ac": ac}


def _por_equipo(filas):
    out = {}
    for r in filas:
        for eq in (r["local"], r["visita"]):
            out.setdefault(eq, []).append(_vista(r, eq))
    return out


def _media(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def _resumen(ps):
    if not ps:
        return None
    n = len(ps)
    pts = sum(3 if p["res"] == "V" else 1 if p["res"] == "E" else 0 for p in ps)
    con_cor = [p for p in ps if p["cf"] is not None and p["cc"] is not None]
    con_am = [p for p in ps if p["af"] is not None and p["ac"] is not None]
    return {"pj": n, "v": sum(p["res"] == "V" for p in ps), "e": sum(p["res"] == "E" for p in ps),
            "d": sum(p["res"] == "D" for p in ps), "ppp": round(pts / n, 2),
            "gf": round(sum(p["gf"] for p in ps) / n, 2), "gc": round(sum(p["gc"] for p in ps) / n, 2),
            "over25": round(sum(p["gf"] + p["gc"] > 2 for p in ps) / n, 3),
            "btts": round(sum(p["gf"] > 0 and p["gc"] > 0 for p in ps) / n, 3),
            "cero": round(sum(p["gc"] == 0 for p in ps) / n, 3),
            "cor_f": _media([p["cf"] for p in con_cor]), "cor_c": _media([p["cc"] for p in con_cor]),
            "ama_f": _media([p["af"] for p in con_am]), "ama_c": _media([p["ac"] for p in con_am])}


def _liga_de(ps):
    """Liga del equipo: la de más partidos en su última temporada (sin copas)."""
    de_liga = [p for p in ps if p["liga"] not in COPAS]
    if not de_liga:
        return None
    ult = de_liga[-1]["liga"]
    return ult


def _temporadas(ps, liga):
    de = [p for p in ps if p["liga"] == liga]
    orden = []
    for p in de:
        if p["temporada"] not in orden:
            orden.append(p["temporada"])
    act = orden[-1] if orden else None
    ant = orden[-2] if len(orden) > 1 else None
    return act, ant, [p for p in de if p["temporada"] == act], [p for p in de if p["temporada"] == ant]


def equipos(datos: Path, partidos):
    """{'<clave de liga>|<equipo>': forma} de los equipos de `partidos` (lista con 'clave' = 'LIGA|local|visita')."""
    por_eq = _por_equipo(cargar(datos))
    out = {}
    for p in partidos:
        partes = (p.get("clave") or "").split("|")
        if len(partes) != 3:
            continue
        for eq in partes[1:]:
            ps = por_eq.get(eq)
            if not ps or eq in out:
                continue
            liga = _liga_de(ps)
            act = ant = None
            ta = tb = None
            if liga:
                ta, tb, pa, pb = _temporadas(ps, liga)
                act, ant = _resumen(pa), _resumen(pb)
            out[eq] = {
                "liga": LABEL.get(liga, liga) if liga else None,
                "ult5": [{"fecha": x["fecha"], "comp": LABEL.get(x["liga"], x["liga"]), "casa": x["casa"],
                          "rival": x["rival"], "gf": x["gf"], "gc": x["gc"], "res": x["res"]} for x in ps[-5:][::-1]],
                "temporada": {"nombre": ta, **act} if act else None,
                "anterior": {"nombre": tb, **ant} if ant else None,
            }
    return out


RACHAS = [  # (código, texto, condición sobre el partido visto por el equipo)
    ("victorias", "Victorias seguidas", lambda p: p["res"] == "V"),
    ("invicto", "Sin perder", lambda p: p["res"] != "D"),
    ("sin_ganar", "Sin ganar", lambda p: p["res"] != "V"),
    ("derrotas", "Derrotas seguidas", lambda p: p["res"] == "D"),
    ("over25", "Partidos con más de 2.5 goles", lambda p: p["gf"] + p["gc"] > 2),
    ("under25", "Partidos con menos de 2.5 goles", lambda p: p["gf"] + p["gc"] < 3),
    ("btts", "Ambos anotan", lambda p: p["gf"] > 0 and p["gc"] > 0),
    ("cero", "Portería a cero", lambda p: p["gc"] == 0),
    ("anota", "Anotando", lambda p: p["gf"] > 0),
    ("sin_anotar", "Sin anotar", lambda p: p["gf"] == 0),
    ("primer_gol", "Anotando el primer gol", lambda p: p["pg"] is True),
    ("roja", "Partidos con tarjeta roja", lambda p: (p["rojas"] or 0) > 0),
    ("amarillas", "Más de 4.5 amarillas en el partido", lambda p: (p["ama"] or 0) > 4),
    ("corners", "Más de 9.5 córners en el partido", lambda p: (p["cor"] or 0) > 9),
]
MIN_RACHA = {"roja": 1, "primer_gol": 2, "amarillas": 2, "corners": 2}  # para que cada liga tenga su racha
POR_LIGA = 10                     # máximo de equipos por liga en cada racha
VALOR = {  # lo que se muestra de cada partido en las rachas nuevas (en lugar de V/E/D)
    "primer_gol": lambda p: f"{p['gf']}-{p['gc']}",
    "roja": lambda p: str(p["rojas"]),
    "amarillas": lambda p: str(p["ama"]),
    "corners": lambda p: str(p["cor"]),
}


def _con_eventos(datos: Path, filas, hoy: date):
    """Agrega a cada partido de liga de este año y el anterior el primer gol (pg) y las rojas (rl, rv) de ESPN."""
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import eventos_espn as ee
        cruce = ee.Cruce(datos, ee.eventos(datos, {hoy.year - 1, hoy.year}))
    except Exception as e:  # sin ESPN no hay esas dos rachas; lo demás sigue igual
        print("eventos de ESPN no disponibles:", e)
        return 0
    n = 0
    desde = f"{hoy.year - 1}-01-01"
    for r in filas:
        if r["fecha"] < desde or r["liga"] not in ee.SLUG:
            continue
        x = cruce.buscar(r["liga"], r["fecha"], r["local"], r["visita"], r["gl"], r["gv"])
        if x:
            r.update(pg=x["pg"], rl=x["rl"], rv=x["rv"]); n += 1
    return n


def tendencias(datos: Path, hoy: date, top=12):
    filas = cargar(datos)
    desde = (hoy - timedelta(days=ACTIVA_DIAS)).isoformat()
    activas = {r["liga"] for r in filas if r["fecha"] >= desde and r["liga"] in LIGAS}
    n_ev = _con_eventos(datos, [r for r in filas if r["liga"] in activas], hoy)
    print(f"tendencias: primer gol y rojas de ESPN en {n_ev} partidos")
    por_eq = _por_equipo([r for r in filas if r["liga"] in activas])
    rachas = {c: [] for c, _, _ in RACHAS}
    temporada = []
    for eq, ps in por_eq.items():
        liga = _liga_de(ps)
        if liga not in activas:
            continue
        _, _, pa, _ = _temporadas(ps, liga)
        if not pa or pa[-1]["fecha"] < desde:
            continue
        ult = [{"res": p["res"], "gf": p["gf"], "gc": p["gc"], "rival": p["rival"], "casa": p["casa"]} for p in pa[-8:][::-1]]
        for c, _, cond in RACHAS:
            n = 0
            for p in reversed(pa):
                if not cond(p):
                    break
                n += 1
            if n >= MIN_RACHA.get(c, 3):
                x = {"equipo": eq, "liga": LABEL[liga], "n": n, "ult": ult[:max(5, min(n, 8))]}
                if c in VALOR:
                    x["vals"] = [{"v": VALOR[c](p), "rival": p["rival"], "casa": p["casa"]} for p in pa[-min(n, 8):][::-1]]
                rachas[c].append(x)
        if len(pa) >= MIN_PJ:
            r = _resumen(pa)
            temporada.append({"equipo": eq, "liga": LABEL[liga], **{k: r[k] for k in
                              ("pj", "ppp", "gf", "gc", "over25", "btts", "cero", "cor_f", "cor_c", "ama_f", "ama_c")}})
    for c in rachas:
        rachas[c].sort(key=lambda x: (-x["n"], x["equipo"]))
        cuenta = {}
        rachas[c] = [x for x in rachas[c] if cuenta.setdefault(x["liga"], [0]).__setitem__(0, cuenta[x["liga"]][0] + 1)
                     or cuenta[x["liga"]][0] <= POR_LIGA]
    out = {
        "ligas": sorted({LABEL[c] for c in activas}),
        "rachas": [{"codigo": c, "titulo": t, "equipos": rachas[c]} for c, t, _ in RACHAS],
        "temporada": sorted(temporada, key=lambda x: (x["liga"], x["equipo"])),
        "top": top,
    }
    # 14-dic-2026: rachas y temporada por jugador (goles, tiros, tiros a portería, faltas, amarillas y rojas de ESPN)
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import eventos_espn as ee
        import jugadores_tend as jt
        inicio = {}
        for liga in activas:
            de = [r for r in filas if r["liga"] == liga]
            act = de[-1]["temporada"] if de else None
            fechas = [r["fecha"] for r in de if r["temporada"] == act]
            if fechas:
                inicio[liga] = min(fechas)
        out["jugadores"] = jt.construir(datos, inicio, LABEL, ee.SLUG, hoy.year)
    except Exception as e:  # sin ESPN el apartado de jugadores no sale; lo de equipos sigue igual
        print("tendencias de jugadores no disponibles:", e)
    return out


if __name__ == "__main__":
    import json, os, sys
    d = Path(os.environ.get("FUTBOL_DATA_DIR", "/home/user/pronos-fut/datos"))
    t = tendencias(d, date.today())
    print(len(t["ligas"]), "ligas;", {r["codigo"]: len(r["equipos"]) for r in t["rachas"]}, len(t["temporada"]), "equipos")
    ps = json.loads((d / "dashboard" / "partidos.json").read_text(encoding="utf-8"))
    e = equipos(d, ps)
    print(len(e), "equipos con forma")
    k = sys.argv[1] if len(sys.argv) > 1 else next(iter(e))
    print(json.dumps(e.get(k), ensure_ascii=False, indent=1)[:1500])
