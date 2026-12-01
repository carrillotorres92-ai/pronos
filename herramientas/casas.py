"""Momios de referencia de Caliente y Playdoit para los mercados de fútbol (27-nov-2026).

obtener(partidos) -> {sel: {"caliente": decimal, "playdoit": decimal}}, donde `sel` es la clave del mercado del
modelo ("E0-01|1", "E0-01|goles_mas:2.5", "E0-01|hc_v:+1.5", ...). Solo lectura de páginas públicas; si una casa
no responde, se sigue sin ella. Los momios son de referencia: no cambian las probabilidades.

- Playdoit (plataforma Altenar): una sola consulta trae 1X2, doble oportunidad, empate no válido, total principal y
  ambos marcan de todos los partidos.
- Caliente: la página de cada liga trae el 1X2; la página de cada partido (solo los de las próximas HORAS_DETALLE)
  trae además doble oportunidad, ambos anotan, totales de goles, goles por equipo, empate no acción y hándicap asiático.
"""
import html
import json
import re
import time
import unicodedata
from pathlib import Path
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher

import requests

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
      "Accept-Language": "es-MX,es;q=0.9"}
HORAS_DETALLE = 48
PAUSA = 0.6  # segundos entre páginas de Caliente, para no cargar su sitio
HILOS = 3
CACHE = Path(__file__).with_name("casas_cache.json")
MX = timezone(timedelta(hours=-6))

CAL = "https://sports.caliente.mx"
# liga del modelo -> páginas de liga en Caliente (se dejan las dos variantes cuando el sitio tiene dos)
CAL_LIGAS = {
    "LaLiga": ["/es_MX/La-Liga"], "Premier League": ["/es_MX/Premier-League"], "Serie A": ["/es_MX/Serie-A"],
    "Bundesliga": ["/es_MX/Bundesliga-1"], "Ligue 1": ["/es_MX/Ligue-1"], "Eredivisie": ["/es_MX/Eredivisie"],
    "Primeira Liga": ["/es_MX/Primeira-Liga"], "Champions League": ["/es_MX/Champions-League"],
    "Europa League": ["/es_MX/Liga-Europa"], "Conference League": ["/es_MX/t/413776/UEFA-Europa-Conference-League"],
    "Liga MX": ["/es_MX/Liga-MX"], "MLS": ["/es_MX/EE.UU-MLS"],
    "Superliga de Turquía": ["/es_MX/t/19363/Turqu%C3%ADa-superliga"],
    "Primera División de Bélgica": ["/es_MX/t/19372/Belgica-1ra-Divisi%C3%B3n-A"],
    "Brasileirão": ["/es_MX/t/2400790/Brasil-Serie-A"], "Bundesliga de Austria": ["/es_MX/t/19347/Austria-Bundesliga"],
    "Saudi Pro League": ["/es_MX/t/19361/Arabia-Saud%C3%ADta-Liga-Profesional"],
    "Liga Profesional Argentina": ["/es_MX/t/19296/Argentina-Liga-Profesional-de-F%C3%BAtbol"],
    "Copa del Rey": ["/es_MX/t/53716/Espa%C3%B1a-Copa-Del-Rey"], "LaLiga 2": ["/es_MX/t/51391/Espa%C3%B1a-Segunda"],
    "Championship": ["/es_MX/t/48275/Inglaterra-Championship"], "Serie B": ["/es_MX/t/19328/Serie-B"],
    "2. Bundesliga": ["/es_MX/t/61167/Alemania-Bundesliga-2"], "Ligue 2": ["/es_MX/t/19405/Ligue-2"],
    "Premiership de Escocia": ["/es_MX/t/19208/Escocia-Premiership"],
}
PLAYDOIT = ("https://sb2frontend-altenar2.biahosted.com/api/widget/GetEvents?culture=es-ES&timezoneOffset=360"
            "&integration=playdoit2&deviceType=1&numFormat=en-GB&countryCode=MX&eventCount=0&sportId=66&champIds=0")

_RUIDO = {"fc", "cf", "cd", "sc", "ac", "afc", "club", "de", "del", "la", "el", "the", "ud", "sd", "rc", "ca", "cr", "ec",
          "fk", "sk", "bk", "if", "sv", "vfb", "vfl", "tsg", "1.", "as", "ss", "us", "real", "deportivo", "calcio", "atletico"}


def _norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    return " ".join(w for w in s.split() if w not in _RUIDO) or s.strip()


def _sim(a, b):
    a, b = _norm(a), _norm(b)
    if not a or not b:
        return 0
    if a == b:
        return 1
    r = SequenceMatcher(None, a, b).ratio()
    ta, tb = set(a.split()), set(b.split())
    if ta and tb and (ta <= tb or tb <= ta):
        r = max(r, 0.85)
    return r


def _emparejar(local, visita, eventos):
    """El evento de la casa con ambos equipos parecidos (y en el mismo orden)."""
    mejor, puntos = None, 0
    for e in eventos:
        a, b = _sim(local, e["local"]), _sim(visita, e["visita"])
        if a >= 0.6 and b >= 0.6 and a + b > puntos:
            mejor, puntos = e, a + b
    return mejor


def _dec(x):
    try:
        v = float(x)
        return round(v, 3) if v > 1 else None
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- Playdoit
def eventos_playdoit():
    d = requests.get(PLAYDOIT, headers={**UA, "Origin": "https://www.playdoit.mx", "Referer": "https://www.playdoit.mx/"},
                     timeout=40).json()
    O = {o["id"]: o for o in d.get("odds", [])}
    M = {m["id"]: m for m in d.get("markets", [])}
    C = {c["id"]: c["name"] for c in d.get("competitors", [])}
    out = []
    for e in d.get("events", []):
        cs = e.get("competitorIds") or []
        if len(cs) != 2 or e.get("status") not in (0, None):
            continue
        m = {}
        for mid in e.get("marketIds", []):
            mk = M.get(mid)
            if not mk:
                continue
            ods = [O[i] for i in mk.get("oddIds", []) if i in O]
            t = mk.get("typeId")
            for o in ods:
                p, ot = _dec(o.get("price")), o.get("typeId")
                if not p:
                    continue
                if t == 1:
                    m[{1: "1", 2: "X", 3: "2"}.get(ot)] = p
                elif t == 10:
                    m[{9: "1X", 10: "12", 11: "X2"}.get(ot)] = p
                elif t == 11:
                    m[{1: "dnb_1", 3: "dnb_2"}.get(ot)] = p
                elif t == 18 and mk.get("sv"):
                    m[{12: "goles_mas:", 13: "goles_menos:"}.get(ot, "?") + str(mk["sv"])] = p
                elif t == 29:
                    m[{74: "btts_si", 76: "btts_no"}.get(ot)] = p
        m.pop(None, None)
        out.append({"local": C.get(cs[0], ""), "visita": C.get(cs[1], ""), "inicio": e.get("startDate"), "m": m})
    return out


# ---------------------------------------------------------------- Caliente
def _botones(t):
    """(título, nombre, línea, decimal, ev_id, mkt_id) de cada botón de apuesta en un trozo de HTML."""
    for b in re.finditer(r'<button[^>]*name="add-to-slip"[^>]*title="([^"]*)"[^>]*class="([^"]*)"[^>]*>(.*?)</button>', t, re.S):
        body, cls = b.group(3), b.group(2)
        dec = re.search(r'class="price dec"[^>]*>([^<]*)<', body)
        if not dec:
            continue
        nm = re.search(r'class="seln-name">(.*?)</span>', body, re.S)
        hc = re.search(r'class="seln-hcap">([^<]*)<', body)
        ev = re.search(r"\bev-(\d+)", cls)
        mk = re.search(r"\bmkt-(\d+)", cls)
        yield (html.unescape(b.group(1)).strip(), re.sub(r"<[^>]+>|\s+", " ", nm.group(1)).strip() if nm else "",
               hc.group(1).strip() if hc else "", _dec(dec.group(1)), ev.group(1) if ev else None, mk.group(1) if mk else None)


def eventos_caliente_liga(ruta, s):
    t = s.get(CAL + ruta, headers=UA, timeout=30).text
    por_ev = {}
    for tit, _, _, dec, ev, mk in _botones(t):
        if ev:
            por_ev.setdefault((ev, mk), {}).setdefault(tit, dec)  # el mismo botón sale también en «destacados»
    out = []
    for (ev, _), d in por_ev.items():
        bs = list(d.items())
        if len(bs) == 3 and bs[1][0].lower().startswith("empate"):
            out.append({"id": ev, "local": bs[0][0], "visita": bs[2][0],
                        "m": {"1": bs[0][1], "X": bs[1][1], "2": bs[2][1]}})
    return out


def _linea(x):
    x = x.replace(" ", "")
    if "/" in x:  # línea partida (0/-0.5): no corresponde a ninguna línea del modelo
        return None
    try:
        v = float(x)
    except ValueError:
        return None
    return f"{v:+g}" if v else None


def detalle_caliente(ev_id, local, visita, s):
    t = s.get(f"{CAL}/es_MX/e/{ev_id}", headers=UA, timeout=40).text
    m = {}
    for parte in re.split(r'<span class="mkt-name">', t)[1:]:
        nombre = re.sub(r"\s+", " ", html.unescape(parte.split("</span>", 1)[0])).strip()
        bs = list(_botones(parte))
        if not bs:
            continue
        if nombre == "Doble Oportunidad" and len(bs) == 3:
            for tit, _, _, dec, *_ in bs:
                a, _, b = tit.partition("/")
                if b.strip().lower() == "empate":
                    m["1X" if _sim(a, local) > _sim(a, visita) else "X2"] = dec
                else:
                    m["12"] = dec
        elif nombre == "Ambos Equipos Anotan":
            for tit, *_r in bs:
                m["btts_si" if tit.lower().startswith("s") else "btts_no"] = _r[2]
        elif nombre in ("Total Goles Over/Under", f"Over/Under {local} Total de Goles", f"Over/Under {visita} Total de Goles") \
                or re.fullmatch(r"Over/Under (.+) Total de Goles", nombre):
            if nombre == "Total Goles Over/Under":
                pre = "goles_"
            else:
                eq = nombre[len("Over/Under "):-len(" Total de Goles")]
                pre = "gl_" if _sim(eq, local) >= _sim(eq, visita) else "gv_"
            for tit, nm, hc, dec, *_ in bs:
                if nm in ("Over", "Under") and hc:
                    m[f"{pre}{'mas' if nm == 'Over' else 'menos'}:{float(hc):g}"] = dec
        elif nombre == "Empate No Acción" and len(bs) == 2:
            m["dnb_1"], m["dnb_2"] = bs[0][3], bs[1][3]
        elif nombre == "Hándicap Asiático":
            for tit, nm, hc, dec, *_ in bs:
                ln = _linea(hc)
                if ln:
                    lado = "hc_l" if _sim(nm, local) >= _sim(nm, visita) else "hc_v"
                    m[f"{lado}:{ln}"] = dec
    return m


# ---------------------------------------------------------------- todo junto
def obtener(partidos, ahora=None, log=print):
    ahora = ahora or datetime.now(MX)
    limite = (ahora + timedelta(hours=HORAS_DETALLE)).strftime("%Y-%m-%d %H:%M")
    out = {}

    def poner(pid, m, casa):
        for k, v in m.items():
            if v:
                out.setdefault(f"{pid}|{k}", {})[casa] = v

    try:
        evp = eventos_playdoit()
        n = 0
        for r in partidos:
            e = _emparejar(r["local"], r["visitante"], evp)
            if e:
                poner(r["id"], e["m"], "playdoit"); n += 1
        log(f"Playdoit: {n} de {len(partidos)} partidos con momios")
    except Exception as ex:
        log(f"(Playdoit sin momios: {ex})")

    try:
        s = requests.Session()
        evc, vistas = [], set()
        for liga in sorted({r["liga"] for r in partidos}):
            for ruta in CAL_LIGAS.get(liga, []):
                if ruta in vistas:
                    continue
                vistas.add(ruta)
                try:
                    evc += eventos_caliente_liga(ruta, s)
                except Exception as ex:
                    log(f"(Caliente {liga}: {ex})")
                time.sleep(PAUSA)
        n, cola = 0, []
        for r in partidos:
            e = _emparejar(r["local"], r["visitante"], evc)
            if not e:
                continue
            poner(r["id"], e["m"], "caliente"); n += 1
            if f"{r['fecha']} {r.get('hora') or '00:00'}" <= limite:
                cola.append((r, e))

        def uno(par):  # una sesión por hilo; tres a la vez con pausa, para no cargar el sitio
            r, e = par
            time.sleep(PAUSA)
            return r, detalle_caliente(e["id"], e["local"], e["visita"], requests.Session())
        d = 0
        with ThreadPoolExecutor(max_workers=HILOS) as ex_:
            for fut in [ex_.submit(uno, x) for x in cola]:
                try:
                    r, m = fut.result()
                    poner(r["id"], m, "caliente"); d += 1
                except Exception as ex:
                    log(f"(Caliente, un partido sin detalle: {ex})")
        log(f"Caliente: {n} de {len(partidos)} partidos con momios ({d} con todos sus mercados)")
    except Exception as ex:
        log(f"(Caliente sin momios: {ex})")
    return out


def leer_cache(horas=14):
    """Momios guardados por la última corrida (si tienen menos de `horas`); {} si no hay."""
    try:
        c = json.loads(CACHE.read_text(encoding="utf-8"))
        if datetime.now(MX) - datetime.fromisoformat(c["hora"]) <= timedelta(hours=horas):
            return c["momios"]
    except Exception:
        pass
    return {}


if __name__ == "__main__":
    # python casas.py           guarda casas_cache.json con los momios de los partidos por jugar
    # python casas.py Chelsea   solo prueba: imprime los momios de los partidos que contienen ese texto
    import os, sys
    base = Path(os.environ.get("FUTBOL_DATA_DIR", "futbol_data")) / "dashboard"
    ps = json.loads((base / "partidos.json").read_text(encoding="utf-8"))
    hoy = datetime.now(MX).strftime("%Y-%m-%d")
    ps = [p for p in ps if p["fecha"] >= hoy]
    if len(sys.argv) > 1:
        ps = [p for p in ps if sys.argv[1].lower() in (p["local"] + p["visitante"]).lower()]
    r = obtener(ps)
    print(len(r), "mercados con momio")
    if len(sys.argv) > 1:
        for k in list(r)[:40]:
            print(k, r[k])
    elif r:
        CACHE.write_text(json.dumps({"hora": datetime.now(MX).isoformat(timespec="minutes"), "momios": r}), encoding="utf-8")
