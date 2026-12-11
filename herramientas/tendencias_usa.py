"""Tendencias de NBA, NFL, NHL, MLB, LMP, LMB y NCAA para el sitio (6-dic-2026, plan VIP).

Para cada equipo con juego por jugar: sus últimos 10 juegos (rival, local o visita, marcador, la línea de hándicap y
el total del juego desde su lado). La página saca de ahí récord, puntos, hándicap cubierto, más/menos del total y
rachas en los últimos 5 o 10. Las tendencias por jugador salen de usa/props.json (bitácora de 10 juegos + línea).
NHL (11-dic-2026): "porteros" con quién fue titular en los últimos 10 juegos de cada equipo y la bitácora de cada
portero (tiros, atajadas, goles en contra, decisión), de POR_NHL.csv.
Lee los CSV históricos de pronos-deportes/_datos; no baja nada.
"""
import csv
from pathlib import Path

N = 10
LIGAS = ("NBA", "NFL", "NHL", "MLB", "LMP", "LMB", "NCAAM", "NCAAW")


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _nombres(juegos, datos: Path):
    """abreviatura -> nombre como lo muestra el sitio, por liga."""
    out = {}
    try:  # nombres oficiales de pronos-deportes (NBA, NFL, MLB, LMP, LMB): primer nombre de cada lista
        import importlib.util
        spec = importlib.util.spec_from_file_location("teams_dep", datos.parent / "_skill" / "scripts" / "teams.py")
        tm = importlib.util.module_from_spec(spec); spec.loader.exec_module(tm)
        for k, tabla in tm.TABLES.items():
            out[k.upper()] = {abr: v[0] for abr, v in tabla.items() if v}
    except Exception:
        pass
    for lg in ("NHL", "NCAAM", "NCAAW"):
        p = datos / f"{lg}_equipos.csv"
        if p.exists():
            with p.open(encoding="utf-8") as fh:
                for r in csv.DictReader(fh):
                    out.setdefault(lg, {})[r["abr"]] = r["nombre"]
    for j in juegos:  # lo que usa el sitio manda
        lg = j.get("liga")
        if j.get("local_abr"):
            out.setdefault(lg, {})[j["local_abr"]] = j["local"]
        if j.get("visita_abr"):
            out.setdefault(lg, {})[j["visita_abr"]] = j["visitante"]
    return out


def construir(juegos_dash, ids, datos: Path):
    """juegos_dash: dashboard_datos/juegos.json completo (trae local_abr/visita_abr); ids: juegos por jugar."""
    nombres = _nombres(juegos_dash, datos)
    quienes = {}
    for j in juegos_dash:
        if j.get("id") in ids and j.get("local_abr") and j.get("visita_abr"):
            for abr in (j["local_abr"], j["visita_abr"]):
                quienes.setdefault(j["liga"], set()).add(abr)
    equipos = {}
    for lg, abrs in quienes.items():
        p = datos / f"{lg}.csv"
        if not p.exists():
            continue
        nom = nombres.get(lg, {})
        logs = {}
        with p.open(encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                hp, ap = _f(r.get("hp")), _f(r.get("ap"))
                if hp is None or ap is None or r.get("stype") not in ("reg", "post"):
                    continue
                sp, tl = _f(r.get("spread")), _f(r.get("total_line"))
                for casa, yo, rival, pf, pc in ((True, r["home"], r["away"], hp, ap), (False, r["away"], r["home"], ap, hp)):
                    if yo not in abrs:
                        continue
                    logs.setdefault(yo, []).append({
                        "fecha": r["date"][:10], "rival": nom.get(rival, rival), "casa": casa,
                        "pf": int(pf) if pf == int(pf) else pf, "pc": int(pc) if pc == int(pc) else pc,
                        # hándicap desde el lado del equipo (el CSV lo trae desde el local; negativo = favorito)
                        "sp": None if sp is None else (sp if casa else -sp), "tl": tl})
        for abr, ps in logs.items():
            ps.sort(key=lambda x: x["fecha"])
            equipos[f"{lg}|{nom.get(abr, abr)}"] = ps[-N:][::-1]
    porteros = _porteros(quienes.get("NHL", set()), nombres.get("NHL", {}), datos)
    return {"equipos": equipos, "porteros": porteros["equipos"], "sv_liga": porteros["sv_liga"]}


def _porteros(abrs, nom, datos: Path):
    """Por equipo de la NHL con juego por jugar: titulares de sus últimos 10 juegos (del más reciente al más viejo)
    y la bitácora de cada portero que usó esta temporada (últimos 10 juegos suyos, del más viejo al más reciente)."""
    p = datos / "POR_NHL.csv"
    if not abrs or not p.exists():
        return {"equipos": {}, "sv_liga": None}
    with p.open(encoding="utf-8") as fh:
        filas = [r for r in csv.DictReader(fh) if r.get("stype") == "reg"]
    if not filas:
        return {"equipos": {}, "sv_liga": None}
    temp = max(r["season"] for r in filas)
    filas = [r for r in filas if r["season"] == temp]
    sa_l = sum(_f(r["sa"]) or 0 for r in filas); sv_l = sum(_f(r["sv"]) or 0 for r in filas)
    out = {}
    for abr in abrs:
        mias = sorted((r for r in filas if r["team"] == abr), key=lambda r: (r["date"], r["gid"]))
        if not mias:
            continue
        juegos = {}
        for r in mias:
            juegos.setdefault(r["gid"], {"fecha": r["date"], "tit": None})
            if r["gs"] == "1":
                juegos[r["gid"]]["tit"] = r["pid"]
        ult = sorted(juegos.values(), key=lambda j: j["fecha"])[-N:][::-1]
        lista = []
        for pid in {r["pid"] for r in mias}:
            rs = [r for r in mias if r["pid"] == pid]
            log = rs[-N:]
            lista.append({"pid": pid, "nombre": rs[-1]["name"],
                          "temp": {"jj": len(rs), "tit": sum(r["gs"] == "1" for r in rs), "sa": sum(int(_f(r["sa"]) or 0) for r in rs),
                                   "sv": sum(int(_f(r["sv"]) or 0) for r in rs), "ga": sum(int(_f(r["ga"]) or 0) for r in rs),
                                   "g": sum(r["dec"] == "G" for r in rs), "p": sum(r["dec"] == "P" for r in rs), "ot": sum(r["dec"] == "OT" for r in rs)},
                          "log": {"f": [r["date"] for r in log], "rival": [nom.get(r["opp"], r["opp"]) for r in log],
                                  "tit": [r["gs"] == "1" for r in log], "sa": [int(_f(r["sa"]) or 0) for r in log],
                                  "sv": [int(_f(r["sv"]) or 0) for r in log], "ga": [int(_f(r["ga"]) or 0) for r in log],
                                  "dec": [r["dec"] for r in log]}})
        lista.sort(key=lambda x: (-sum(j["tit"] == x["pid"] for j in ult), -x["temp"]["tit"]))
        out[f"NHL|{nom.get(abr, abr)}"] = {"ult": [{"fecha": j["fecha"], "tit": j["tit"]} for j in ult], "lista": lista}
    return {"equipos": out, "sv_liga": round(sv_l / sa_l, 4) if sa_l else None}


if __name__ == "__main__":
    import json, os, sys
    dep = Path(os.environ.get("DEPORTES_DIR", "/home/user/pronos-deportes/dashboard_datos"))
    datos = Path(os.environ.get("DEPORTES_DATA_DIR", "/home/user/pronos-deportes/_datos"))
    js = json.loads((dep / "juegos.json").read_text(encoding="utf-8"))
    t = construir(js, {j["id"] for j in js}, datos)
    print(len(t["equipos"]), "equipos")
    k = sys.argv[1] if len(sys.argv) > 1 else next(iter(t["equipos"]))
    print(k, json.dumps(t["equipos"].get(k), ensure_ascii=False)[:800])
