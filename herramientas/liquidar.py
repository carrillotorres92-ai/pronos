"""Liquida selecciones contra lo que pasó (desde el 22-nov-2026).

Lo usan:
- publicar_web.py para la pestaña Resultados (los pronósticos que se daban en cada partido, cumplidos o no);
- liquidar_parlays() para los parlays que cada usuario guarda en la tabla mis_parlays de Supabase.

Una selección es un dict con: dep ("futbol" o "usa"), partido_id (fútbol: "LIGA|local|visitante|AAAA-MM-DD" con los
nombres de los datos; otros deportes: el id del juego), local y visitante (nombres que se muestran), grupo y mercado
(el texto tal como se publica) y, en las de jugador, pid. Resultado: "acierto", "fallo", "anulada" (empate no válido
con empate, jugador que no fue titular, dato que no existe) o "pendiente" (el partido aún no tiene resultado).
"""
import json, os, re, sys
from datetime import datetime, timedelta
from pathlib import Path

SKILL = Path(r"C:\Users\cesar\.claude\skills\futbol-predictor")
DATOS = Path(os.environ.get("FUTBOL_DATA_DIR", SKILL / "datos"))
HERR = Path(__file__).resolve().parent
NUM = r"(\d+(?:\.\d+)?)"


def _leer(p, defecto):
    p = Path(p)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else defecto


# ---------------------------------------------------------------- datos reales
class Reales:
    """Carga perezosa de lo real: evaluados (fútbol), medio tiempo de los CSV, alineaciones y resultados de EE. UU."""

    def __init__(self):
        self._ev = None
        self._usa = None
        self._ht = {}
        self._L = None

    def futbol(self, pid):
        if self._ev is None:
            self._ev = {e["partido_id"]: e for e in _leer(DATOS / "dashboard" / "evaluados.json", [])}
        return self._ev.get(pid)

    def medio_tiempo(self, pid):
        """(goles local, goles visita) al descanso desde el CSV de la liga, o None."""
        liga, loc, vis, fecha = pid.split("|")
        if liga not in self._ht:
            try:
                sys.path.insert(0, str(SKILL / "scripts"))
                from fd_common import load_league
                df = load_league(liga)
                self._ht[liga] = {(r.home, r.away, str(r.date)[:10]): (r.hthg, r.htag) for r in df.itertuples()}
            except Exception:
                self._ht[liga] = {}
        d = datetime.fromisoformat(fecha)
        for k in (0, -1, 1):
            v = self._ht[liga].get((loc, vis, (d + timedelta(days=k)).date().isoformat()))
            if v and v[0] == v[0] and v[1] == v[1]:  # sin NaN
                return int(v[0]), int(v[1])
        return None

    def corners_equipo(self, pid):
        """(córners local, córners visita) desde el CSV de la liga, o None (25-nov-2026)."""
        liga, loc, vis, fecha = pid.split("|")
        clave = ("cor", liga)
        if clave not in self._ht:
            try:
                sys.path.insert(0, str(SKILL / "scripts"))
                from fd_common import load_league
                df = load_league(liga)
                self._ht[clave] = {(r.home, r.away, str(r.date)[:10]): (r.h_corners, r.a_corners) for r in df.itertuples()}
            except Exception:
                self._ht[clave] = {}
        d = datetime.fromisoformat(fecha)
        for k in (0, -1, 1):
            v = self._ht[clave].get((loc, vis, (d + timedelta(days=k)).date().isoformat()))
            if v and v[0] == v[0] and v[1] == v[1]:
                return int(v[0]), int(v[1])
        return None

    def jugador(self, pid_jug, liga, fecha, nombre=None):
        """{'titular', 'g', 'sot', 'sv'} del jugador en el partido de esa fecha (±1 día), o None.
        Sin pid busca por nombre (3-dic-2026: los parlays guardados no traían pid y salían anulados)."""
        if self._L is None:
            self._L = {}
        if liga not in self._L:
            try:
                sys.path.insert(0, str(SKILL / "scripts"))
                import jugadores as J
                L = J.load_all([liga], DATOS)
                self._L[liga] = L.assign(pid=L.pid.astype(str))
            except Exception:
                self._L[liga] = None
        L = self._L[liga]
        if L is None:
            return None
        import pandas as pd
        d = pd.Timestamp(fecha)
        cerca = (L.date - d).dt.days.abs() <= 1
        if pid_jug:
            f = L[(L.pid == str(pid_jug)) & cerca]
        else:
            import unicodedata
            norm = lambda x: unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower().strip()
            f = L[cerca & (L.name.map(norm) == norm(nombre))]
        if f.empty:
            return None
        r = f.iloc[0]
        return {"titular": bool(r.starter), "g": float(r.g), "sot": float(r.sot), "sv": float(r.get("sv", 0) or 0),
                "sh": float(r.get("sh", 0) or 0)}

    def usa(self, pid):
        if self._usa is None:
            self._usa = {r["id"]: r for r in _leer(HERR / "historial_usa.json", [])}
        return self._usa.get(pid)


# ---------------------------------------------------------------- fútbol
def _mas_menos(texto, valor, patron):
    m = re.match(rf"(Más|Menos) de {NUM} {patron}$", texto)
    if not m:
        return None
    linea = float(m.group(2))
    return (valor > linea) if m.group(1) == "Más" else (valor < linea)


def _futbol(s, R):
    e = R.futbol(s["partido_id"])
    if not e or not e.get("marcador"):
        return "pendiente"
    gl, gv = (int(x) for x in e["marcador"].split("-"))
    L, V, t = s["local"], s["visitante"], s["mercado"]
    goles = {L: gl, V: gv}
    rival = {L: gv, V: gl}
    g = s["grupo"]
    ok = None
    if g == "Resultado":
        ok = gl == gv if t == "Empate" else (goles.get(t[5:], -1) > rival.get(t[5:], 99) if t.startswith("Gana ") else None)
    elif g == "Doble oportunidad":
        if t.endswith(" o empate"):
            x = t[: -len(" o empate")]
            ok = goles[x] >= rival[x] if x in goles else None
        else:
            ok = gl != gv
    elif g == "Empate no válido":
        if gl == gv:
            return "anulada"
        x = t.replace(" (empate no válido)", "")
        ok = goles[x] > rival[x] if x in goles else None
    elif g == "Goles":
        if t.startswith("Total de goles"):
            ok = ((gl + gv) % 2 == 1) == ("impar" in t)
        else:
            ok = _mas_menos(t, gl + gv, "goles")
    elif g == "Ambos marcan":
        ok = (gl > 0 and gv > 0) == t.endswith("sí")
    elif g == "Hándicap":
        t = t.replace(" (hándicap asiático)", "").replace(" (hándicap)", "")  # etiqueta que agrega publicar_web
        m = re.match(rf"(.+) ([+-]{NUM})$", t)
        if m and m.group(1) in goles:
            x, h = m.group(1), float(m.group(2))
            ok = goles[x] + h > rival[x]
    elif g == "Goles por equipo":
        m = re.match(rf"(.+): (más|menos) de {NUM} goles$", t)
        if m and m.group(1) in goles:
            ok = goles[m.group(1)] > float(m.group(3)) if m.group(2) == "más" else goles[m.group(1)] < float(m.group(3))
        elif t.endswith(" gana sin recibir gol"):
            x = t[: -len(" gana sin recibir gol")]
            ok = goles[x] > 0 and rival[x] == 0 if x in goles else None
    elif g == "Marcador exacto":
        ok = t == f"Marcador exacto {gl}-{gv}"
    elif g in ("Amarillas", "Tiros a puerta", "Córners"):
        campo, palabra = {"Amarillas": ("ama_real", "amarillas"), "Tiros a puerta": ("tap_real", "tiros a puerta"),
                          "Córners": ("cor_real", "córners")}[g]
        v = e.get(campo)
        if v is None:
            return "anulada"
        ok = _mas_menos(t, float(v), palabra)
    elif g == "Córners por equipo":
        c = R.corners_equipo(s["partido_id"])
        if not c:
            return "anulada"
        cor = {L: c[0], V: c[1]}
        if t == "Mismos córners":
            ok = c[0] == c[1]
        elif t.startswith("Más córners: "):
            x = t[len("Más córners: "):]
            ok = cor[x] > cor[{L: V, V: L}[x]] if x in cor else None
        else:
            m = re.match(rf"(.+): (más|menos) de {NUM} córners$", t)
            if m and m.group(1) in cor:
                ok = cor[m.group(1)] > float(m.group(3)) if m.group(2) == "más" else cor[m.group(1)] < float(m.group(3))
    elif g in ("1er tiempo", "2º tiempo", "Descanso/final"):
        ht = R.medio_tiempo(s["partido_id"])
        if not ht:
            return "anulada"
        h1, h2 = ht
        if g == "1er tiempo":
            if t == "Empate al descanso":
                ok = h1 == h2
            elif t.endswith(" gana el 1er tiempo"):
                x = t[: -len(" gana el 1er tiempo")]
                ok = ({L: h1, V: h2}[x] > {L: h2, V: h1}[x]) if x in goles else None
            else:
                ok = _mas_menos(t, h1 + h2, "goles en el 1er tiempo")
        elif g == "2º tiempo":
            ok = _mas_menos(t, gl + gv - h1 - h2, "goles en el 2º tiempo")
        else:
            m = re.match(r"Descanso (.+) / final (.+)$", t)
            if m:
                lado = lambda a, b: L if a > b else V if b > a else "empate"
                ok = m.group(1) == lado(h1, h2) and m.group(2) == lado(gl, gv)
    elif g == "Jugadores":
        nombre = t.split(":")[0] if ":" in t else None
        if not s.get("pid") and not nombre:
            return "anulada"
        j = R.jugador(s.get("pid"), s["partido_id"].split("|")[0], s["partido_id"][-10:], nombre)
        if j is None:
            return "pendiente"
        if not j["titular"]:
            return "anulada"  # se publican «si es titular»
        tt = t.replace(" (si es titular)", "")
        if tt.endswith(" anota"):
            ok = j["g"] > 0
        else:
            m = re.match(rf".+: (\d) o más tiros a puerta$", tt)
            m_sh = re.match(rf".+: (\d) o más tiros$", tt)  # 30-nov-2026: tiros totales
            if m:
                ok = j["sot"] >= int(m.group(1))
            elif m_sh:
                ok = j["sh"] >= int(m_sh.group(1))
            else:
                m = re.match(rf".+: (más|menos) de {NUM} atajadas$", tt)
                if m:
                    ok = j["sv"] > float(m.group(2)) if m.group(1) == "más" else j["sv"] < float(m.group(2))
    if ok is None:
        return "anulada"
    return "acierto" if ok else "fallo"


# ---------------------------------------------------------------- NBA, NFL, NHL, MLB y NCAA
def _usa(s, R):
    r = R.usa(s["partido_id"])
    if not r or not r.get("marcador"):
        return "pendiente"
    pv, pl = (int(float(x)) for x in r["marcador"].split("-"))  # el marcador va visitante-local
    L, V, t = s["local"], s["visitante"], s["mercado"]
    t = t.replace(" (hándicap)", "")  # etiqueta que agrega publicar_web (2-dic-2026: salían como anuladas)
    pts = {L: pl, V: pv}
    riv = {L: pv, V: pl}
    ok = None
    if t.startswith("Gana "):
        x = t[5:]
        ok = pts[x] > riv[x] if x in pts else None
    elif re.match(rf"(Más|Menos) de {NUM}$", t):
        m = re.match(rf"(Más|Menos) de {NUM}$", t)
        ok = (pl + pv > float(m.group(2))) if m.group(1) == "Más" else (pl + pv < float(m.group(2)))
    elif re.match(rf"(.+): (más|menos) de {NUM}$", t):
        m = re.match(rf"(.+): (más|menos) de {NUM}$", t)
        x = m.group(1)
        if x in pts:
            ok = pts[x] > float(m.group(3)) if m.group(2) == "más" else pts[x] < float(m.group(3))
    elif re.match(rf"(.+) ([+-]{NUM})$", t):
        m = re.match(rf"(.+) ([+-]{NUM})$", t)
        x = m.group(1)
        if x in pts:
            v = pts[x] + float(m.group(2)) - riv[x]
            if v == 0:
                return "anulada"  # push
            ok = v > 0
    else:
        m = re.match(r"(.+) gana por (\d+)(?:–(\d+)|\+)$", t)
        if m and m.group(1) in pts:
            dif = pts[m.group(1)] - riv[m.group(1)]
            lo = int(m.group(2))
            ok = dif >= lo and (m.group(3) is None or dif <= int(m.group(3)))
    if ok is None:
        return "anulada"
    return "acierto" if ok else "fallo"


def liquidar(s, R=None):
    R = R or Reales()
    try:
        return (_usa if s.get("dep") == "usa" else _futbol)(s, R)
    except Exception:
        return "anulada"


# ---------------------------------------------------------------- parlays de los usuarios (Supabase)
def liquidar_parlays(url, llave):
    """Lee los parlays pendientes de todos los usuarios, liquida cada selección y guarda el estado.
    Corre con la llave de servidor (la tabla no deja que el navegador escriba estos campos)."""
    import requests
    h = {"Authorization": f"Bearer {llave}", "apikey": llave, "Content-Type": "application/json",
         "User-Agent": "publicar-web/1.0"}
    base = f"{url.rstrip('/')}/rest/v1/mis_parlays"
    r = requests.get(f"{base}?estado=eq.pendiente&select=id,selecciones&limit=5000", headers=h, timeout=60)
    if r.status_code == 404 or "does not exist" in r.text or "PGRST205" in r.text:
        print("  (tabla mis_parlays todavía no existe: se omite la revisión de parlays)")
        return
    r.raise_for_status()
    R = Reales()
    n = cerrados = 0
    for p in r.json():
        sels = p["selecciones"]
        for s in sels:
            if s.get("estado") in (None, "pendiente"):
                s["estado"] = liquidar(s, R)
        est = [s["estado"] for s in sels]
        if "fallo" in est:
            estado = "perdido"
        elif "pendiente" in est:
            estado = "pendiente"
        elif all(e == "anulada" for e in est):
            estado = "anulado"
        else:
            estado = "ganado"
        cuerpo = {"selecciones": sels, "estado": estado}
        if estado != "pendiente":
            cuerpo["liquidado"] = datetime.utcnow().isoformat() + "Z"
            cerrados += 1
        u = requests.patch(f"{base}?id=eq.{p['id']}", headers=h, data=json.dumps(cuerpo, ensure_ascii=False).encode("utf-8"), timeout=60)
        u.raise_for_status()
        n += 1
    print(f"  parlays de usuarios revisados: {n} pendientes, {cerrados} cerrados ahora")
