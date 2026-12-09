"""Primer gol y tarjetas rojas de cada partido de liga, desde el marcador público de ESPN (6-dic-2026).

Los CSV del modelo traen córners y amarillas, pero no quién anotó primero ni las rojas. ESPN da, por partido, la
lista de eventos (goles con minuto, tarjetas). Se baja una vez por liga y año (`dates=AAAA`, hasta 1000 partidos)
y se guarda en <datos>/espn_eventos/<slug>_<año>.json: los años anteriores no se vuelven a bajar y el actual se
refresca si tiene más de 6 horas. Sin red, se usa lo que haya en caché (o nada).
"""
import difflib
import json
import re
import time
import unicodedata
import urllib.request
from pathlib import Path

SLUG = {"MEX": "mex.1", "SP1": "esp.1", "E0": "eng.1", "I1": "ita.1", "D1": "ger.1", "F1": "fra.1", "N1": "ned.1",
        "P1": "por.1", "USA": "usa.1", "SAU": "ksa.1", "BRA": "bra.1", "ARG": "arg.1", "T1": "tur.1",
        "AUT": "aut.1", "B1": "bel.1", "D2": "ger.2", "NOR": "nor.1", "G1": "gre.1", "DNK": "den.1",
        "E1": "eng.2", "E2": "eng.3", "E3": "eng.4", "CIT": "ita.coppa_italia", "FAC": "eng.fa", "SCC": "sco.tennents"}
URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={y}&limit=1000"
FRESCO = 6 * 3600


def _min(txt):
    m = re.match(r"\s*(\d+)(?:'\s*\+\s*(\d+))?", txt or "")
    return None if not m else int(m.group(1)) + (int(m.group(2)) / 100 if m.group(2) else 0)


def _evento(e):
    """{fecha, local, visita, gl, gv, pg ('L', 'V' o '' si 0-0), rl, rv} o None (sin terminar o sin eventos)."""
    try:
        c = e["competitions"][0]
        if not c["status"]["type"].get("completed"):
            return None
        side = {t["homeAway"]: t for t in c["competitors"]}
        h, a = side["home"], side["away"]
        hid, aid = h["team"]["id"], a["team"]["id"]
        gl, gv = int(h["score"]), int(a["score"])
        det = c.get("details") or []
        if not det and gl + gv > 0:
            return None
        goles = sorted(((_min(d.get("clock", {}).get("displayValue")), d.get("team", {}).get("id"), bool(d.get("ownGoal")))
                        for d in det if d.get("scoringPlay") and not d.get("shootout")), key=lambda g: (g[0] is None, g[0] or 0))
        pg = ""
        if goles:
            if any(m is None for m, _, _ in goles):
                return None
            # ESPN no siempre marca igual el equipo de un autogol: vale la convención que cuadra con el marcador
            for voltear in (False, True):
                lados = []
                for _, tid, own in goles:
                    s = "L" if tid == hid else "V" if tid == aid else None
                    if s and own and voltear:
                        s = "V" if s == "L" else "L"
                    lados.append(s)
                if None not in lados and lados.count("L") == gl and lados.count("V") == gv:
                    pg = lados[0]
                    break
            else:
                return None
        rojas = lambda tid: sum(1 for d in det if d.get("redCard") and d.get("team", {}).get("id") == tid)
        return {"fecha": e["date"][:10], "local": h["team"]["displayName"], "visita": a["team"]["displayName"],
                "gl": gl, "gv": gv, "pg": pg, "rl": rojas(hid), "rv": rojas(aid)}
    except (KeyError, IndexError, ValueError, TypeError):
        return None


def _bajar(slug, año, carpeta: Path, actual: bool):
    p = carpeta / f"{slug}_{año}.json"
    if p.exists() and (not actual or time.time() - p.stat().st_mtime < FRESCO):
        return json.loads(p.read_text(encoding="utf-8"))
    try:
        req = urllib.request.Request(URL.format(slug=slug, y=año), headers={"User-Agent": "Mozilla/5.0 pronos-sitio"})
        with urllib.request.urlopen(req, timeout=40) as r:
            evs = json.loads(r.read()).get("events", [])
    except Exception:
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else []
    filas = [x for x in (_evento(e) for e in evs) if x]
    carpeta.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(filas, ensure_ascii=False), encoding="utf-8")
    return filas


def _norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"\b(fc|cf|cd|ac|sc|club|de|the|afc|sv|fk|sk)\b|[^a-z0-9 ]", " ", s).split()


def _parecido(a, b):
    na, nb = _norm(a), _norm(b)
    if set(na) & set(nb):
        return 1.0
    return difflib.SequenceMatcher(None, " ".join(na), " ".join(nb)).ratio()


def eventos(datos: Path, años):
    """{código de liga: [eventos]} de los años pedidos (el mayor se trata como el actual)."""
    carpeta = datos / "espn_eventos"
    out = {}
    for cod, slug in SLUG.items():
        out[cod] = [x for y in sorted(años) for x in _bajar(slug, y, carpeta, y == max(años))]
    return out


class Cruce:
    """Busca el evento de ESPN de un partido de los CSV: misma liga, fecha a ±1 día, mismo marcador y nombres
    parecidos (con el mapa de nombres de ESPN del modelo cuando existe)."""

    def __init__(self, datos: Path, evs):
        self.idx = {}
        for cod, filas in evs.items():
            mapa = {}
            p = datos / "espn_cache" / SLUG[cod] / "names.json"
            if p.exists():
                try:
                    mapa = json.loads(p.read_text(encoding="utf-8"))  # nombre del CSV -> nombre de ESPN
                except ValueError:
                    mapa = {}
            self.idx[cod] = (mapa, {})
            for x in filas:
                self.idx[cod][1].setdefault((x["gl"], x["gv"]), []).append(x)

    def buscar(self, cod, fecha, local, visita, gl, gv):
        if cod not in self.idx:
            return None
        mapa, por_marcador = self.idx[cod]
        cands = [x for x in por_marcador.get((gl, gv), []) if abs(_dias(x["fecha"], fecha)) <= 1]
        el, ev = mapa.get(local, local), mapa.get(visita, visita)
        mejor, pm = None, 0.0
        for x in cands:
            s = min(_parecido(el, x["local"]), _parecido(ev, x["visita"]))
            if s > pm:
                mejor, pm = x, s
        return mejor if pm >= 0.6 else None


def _dias(a, b):
    from datetime import date
    return (date.fromisoformat(a) - date.fromisoformat(b)).days
