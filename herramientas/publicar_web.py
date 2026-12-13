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
import argparse, json, os, re, sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
import fragilidad as FR
from fragilidad import FRAGIL

DASH = Path(os.environ.get("FUTBOL_DATA_DIR", r"C:\Users\cesar\.claude\skills\futbol-predictor\datos")) / "dashboard"
WEB = Path(__file__).resolve().parents[1]
DEMO = WEB / "public" / "datos-demo"
MX = ZoneInfo("America/Mexico_City")
DIAS = 7  # horizonte de partidos que se publican
GRUPOS = {"Resultado", "Doble oportunidad", "Goles", "Ambos marcan", "Goles por equipo", "Hándicap",
          "Empate no válido", "Córners", "Córners por equipo", "Tiros a puerta", "Amarillas", "1er tiempo", "2º tiempo"}
CAMPOS_PARTIDO = ["id", "liga", "jornada", "fecha", "hora", "local", "visitante", "p_local_aj", "p_empate_aj",
                  "p_visita_aj", "solo_modelo", "cuota_local", "cuota_empate", "cuota_visita", "goles_local",
                  "goles_visita", "over_2_5", "ambos_marcan", "cor_local", "cor_visita", "nota", "clasico", "clave",
                  # 3-dic-2026: nivel «Alta confianza» (pronos-fut/scripts/confianza.py) y perfil de estilo del partido
                  "alta_confianza", "p_alta_confianza", "perfil_texto"]
CASAS = ("caliente", "playdoit")  # 27-nov-2026: momios de referencia (casas.py los guarda en casas_cache.json)
LIGAS_PRINCIPALES = {"Liga MX", "LaLiga", "Premier League", "Serie A", "Bundesliga", "Ligue 1", "Champions League"}
# 9-dic-2026 (pedido del usuario): categorías de competiciones, las mismas del menú del sitio (public/js/categorias.js).
COPAS_WEB = {"Champions League", "Europa League", "Conference League", "Copa del Rey", "Carabao Cup", "Copa Italia",
             "FA Cup", "Copa de Escocia", "Liga de Naciones UEFA", "Liga de Naciones Concacaf", "Copa Intercontinental",
             "Mundial de Clubes"}
INFERIORES_WEB = {"2. Bundesliga", "Championship", "League One", "League Two", "Segunda División", "Serie B", "Ligue 2", "Eerste Divisie"}


def categoria(liga):
    return "copas" if liga in COPAS_WEB else "inferiores" if liga in INFERIORES_WEB else "pro"


# Parlays por categoría (además del parlay del día), cada uno con riesgo bajo, medio y alto:
#   Avanzada: ligas profesionales y copas. VIP: además divisiones inferiores. Básica: solo el parlay del día.
# El parlay del día (todos los planes) se arma solo con ligas profesionales y la Champions League.
# Cada archivo tiene su regla de acceso por plan en supabase/schema.sql (4b3).
PARLAYS_CATEGORIA = {"pro": "web/parlays_pro.json", "copas": "web/parlays_copas.json",
                     "inferiores": "web/parlays_inferiores.json"}
del_dia_ok = lambda liga: categoria(liga) == "pro" or liga == "Champions League"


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


def armar_parlay(nombre, riesgo, candidatas, n=5, detalle=None):
    usados, legs = set(), []
    for s in candidatas:
        if s["id"] in usados:
            continue
        usados.add(s["id"])
        leg = {"partido": s["partido"], "liga": s["liga"], "fecha": s["fecha"], "hora": s["hora"],
               "seleccion": s["mercado"], "prob": round(s["prob"], 4), "momio_justo": round(1 / s["prob"], 2),
               "cuota": s.get("cuota"), "grupo": s.get("grupo")}
        if s.get("aguante") is not None:
            leg["aguante"] = round(s["aguante"], 4)
        leg.update({k: s[k] for k in CASAS if s.get(k)})  # momios de referencia de Caliente y Playdoit
        if detalle:  # 26-nov-2026: cajas por encuentro (resultado, goles, córners, tarjetas…) y una línea de lectura
            leg.update(detalle(s))
        legs.append(leg)
        if len(legs) == n:
            break
    if len(legs) < 3:
        return None
    p = 1.0
    for l in legs:
        p *= l["prob"]
    out = {"nombre": nombre, "riesgo": riesgo, "selecciones": legs, "prob": round(p, 4), "momio_justo": round(1 / p, 2)}
    if any("aguante" in l for l in legs):
        out["fragiles"] = sum(1 for l in legs if l.get("aguante") is not None and l["aguante"] < FRAGIL)
    return out


# Mercados que entran a los parlays: todos los que se pueden apostar suelto y tienen lectura clara.
# Fuera: marcador exacto y descanso/final (probabilidades muy bajas) y empate no válido (no es un parlay común).
GRUPOS_PARLAY = {"Resultado", "Doble oportunidad", "Goles", "Ambos marcan", "Goles por equipo", "Hándicap",
                 "Córners", "Córners por equipo", "Tiros a puerta", "Amarillas", "1er tiempo", "2º tiempo", "Jugadores"}
BANDAS = {"bajo": (0.78, 0.93), "medio": (0.62, 0.78), "alto": (0.48, 0.62)}
MAX_POR_GRUPO = 2  # para que cada combinación mezcle tipos de mercado
# 9-dic-2026 (a pedido del usuario): índice de fragilidad (fragilidad.py). «Aguante» = probabilidad de que la
# selección se cumpla si el débil anota primero, que es como empiezan la mitad de las sorpresas. Una selección es
# frágil con aguante < 40% (p. ej. «gana el favorito»). Límite de frágiles por parlay para no depender de que el
# débil no anote primero en varios partidos a la vez. No sube la probabilidad: la publicada ya incluye ese escenario.
MAX_FRAGILES = {"bajo": 1, "medio": 2, "alto": 2}


def tipo_jugador(mercado):
    """'X: 1 o más tiros a puerta (si es titular)' -> '1 o más tiros a puerta'; 'X anota (...)' -> 'anota'."""
    texto = mercado.split(" (")[0]
    return texto.split(": ", 1)[1] if ": " in texto else "anota"


def puntaje(m, base_jugador):
    """Misma regla del «Mejor pronóstico»: primero las que superan a lo normal por 3+ puntos, luego 2p − típico."""
    v = ventaja(m, base_jugador)
    return (v >= VENTAJA_MIN, 2 * m["prob"] - (m["prob"] - v))


def ventaja(m, base_jugador):
    """Cuánto ve el modelo por encima de lo normal: prob del partido menos la tasa base de la liga.
    Los mercados de jugador no traen base; se comparan contra el promedio de ese mismo mercado."""
    base = m.get("base")
    if base is None:
        base = base_jugador.get(tipo_jugador(m["mercado"]), m["prob"])
    return m["prob"] - base


# 5-dic-2026 (a pedido del usuario): el parlay del día es el de la PRIMERA corrida del día (fecha de México).
# Las corridas posteriores del mismo día publican ese mismo parlay sin cambios, aunque sus partidos ya hayan empezado.
# Se guarda en herramientas/parlays_del_dia/AAAA-MM-DD.json (va a GitHub, así la PC y la nube usan el mismo).
DIA_PARLAYS = Path(__file__).resolve().parent / "parlays_del_dia"


def parlays_del_dia(dep, t, calcular):
    """Devuelve el parlay congelado de hoy para `dep` ('futbol' o 'usa'); si aún no hay, lo calcula y lo congela.
    Si la primera corrida no pudo armar ninguno (lista vacía), no se congela y la siguiente lo intenta."""
    hoy = t.astimezone(MX).date().isoformat()
    archivo = DIA_PARLAYS / f"{hoy}.json"
    try:
        dia = json.loads(archivo.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        dia = {"fecha": hoy}
    if dia.get(dep):
        print(f"(parlay del día de {dep}: se conserva el de la primera corrida, {dia.get('creado', {}).get(dep, hoy)})")
        return dia[dep]
    pls = calcular()
    if pls:
        dia[dep] = pls
        dia.setdefault("creado", {})[dep] = t.astimezone(MX).isoformat(timespec="minutes")
        DIA_PARLAYS.mkdir(exist_ok=True)
        archivo.write_text(json.dumps(dia, ensure_ascii=False, indent=1), encoding="utf-8")
    return pls


def parlays(mercados, ids_validos, t, grupos=GRUPOS_PARLAY, principales=LIGAS_PRINCIPALES, detalle=None):
    """Tres combinaciones de 5 selecciones, una por partido, solo de partidos del MISMO día de publicación
    (fecha de México) que aún no empiezan (30-nov-2026, a pedido del usuario: el parlay del día se califica completo
    al día siguiente; antes eran las próximas 36 horas y mezclaba fechas).
    En cada partido se toma la mejor opción pronosticada de cualquier mercado (resultado, goles, tarjetas,
    córners, tiros, jugadores...): la de mayor ventaja del modelo sobre la tasa normal, dentro de la banda
    de probabilidad del nivel. Prefiere las ligas principales y no repite más de 2 veces el mismo tipo."""
    hoy = t.astimezone(MX).date().isoformat()
    LIGAS_PRINCIPALES_ = principales
    cerca = [m for m in mercados if m["id"] in ids_validos and m["grupo"] in grupos and m.get("fecha") == hoy
             and datetime.fromisoformat(f"{m['fecha']}T{m.get('hora') or '23:59'}").replace(tzinfo=MX) > t]
    suma = {}
    for m in mercados:
        if m["grupo"] == "Jugadores":
            s = suma.setdefault(tipo_jugador(m["mercado"]), [0.0, 0])
            s[0] += m["prob"]; s[1] += 1
    base_jugador = {k: v[0] / v[1] for k, v in suma.items()}

    out = []
    for riesgo, (lo, hi) in BANDAS.items():
        mejor = {}  # por partido: candidatas ordenadas de mejor a peor
        for m in cerca:
            if lo <= m["prob"] < hi:
                mejor.setdefault(m["id"], []).append(m)
        # 26-nov-2026 (a pedido del usuario): las 5 MEJORES selecciones del nivel, con la regla del «Mejor pronóstico»;
        # la liga ya no da preferencia, solo desempata
        for v in mejor.values():
            v.sort(key=lambda m: puntaje(m, base_jugador), reverse=True)
        partidos = sorted(mejor.values(), key=lambda v: (puntaje(v[0], base_jugador), v[0]["liga"] in LIGAS_PRINCIPALES_),
                          reverse=True)
        elegidas, por_grupo, fragiles = [], {}, 0
        for v in partidos:
            for m in v:  # la mejor de ese partido cuyo tipo aún no se repite demasiado (ni sobra en frágiles)
                fragil = m.get("aguante") is not None and m["aguante"] < FRAGIL
                if fragil and fragiles >= MAX_FRAGILES.get(riesgo, 2):
                    continue
                if por_grupo.get(m["grupo"], 0) < MAX_POR_GRUPO:
                    elegidas.append(m)
                    por_grupo[m["grupo"]] = por_grupo.get(m["grupo"], 0) + 1
                    fragiles += fragil
                    break
            if len(elegidas) == 5:
                break
        out.append(armar_parlay(f"Riesgo {riesgo}", riesgo, elegidas, detalle=detalle))
    return [x for x in out if x]


CAJAS_FUTBOL = [("Resultado", {"Resultado", "Doble oportunidad"}), ("Goles", {"Goles", "Goles por equipo", "Ambos marcan"}),
                ("Córners", {"Córners", "Córners por equipo"}), ("Tarjetas", {"Amarillas"})]
CAJAS_USA = [("Ganador", {"Ganador"}), ("Hándicap", {"Hándicap"}), ("Total", {"Total de puntos", "Total de goles"}),
             ("Por equipo", {"Puntos por equipo"})]


def _mejor_caja(ms, grupos, evitar):
    """La selección de mejor puntaje (55–93%) de esos grupos en el partido, sin repetir la principal."""
    c = [m for m in ms if m["grupo"] in grupos and m.get("base") is not None
         and max(0.55, MEJOR_MIN_GRUPO.get(m["grupo"], 0)) <= m["prob"] <= 0.93
         and m["mercado"] != evitar and not m["mercado"].startswith("Total de goles")]
    if not c:
        return None
    m = max(c, key=lambda m: (m["prob"] - m["base"] >= VENTAJA_MIN, 2 * m["prob"] - m["base"]))
    return [m["mercado"], round(m["prob"], 4)]


def hacer_detalle(mercados, cajas, lectura):
    """Función para armar_parlay: cuatro cajas por encuentro y una línea de lectura."""
    por_id = {}
    for m in mercados:
        por_id.setdefault(m["id"], []).append(m)

    def f(s):
        ms = por_id.get(s["id"], [])
        out = []
        for titulo, grupos in cajas:
            b = _mejor_caja(ms, grupos, s["mercado"])
            if b:
                out.append([titulo, *b])
        return {"cajas": out, "nota": lectura(s)}
    return f


def _corta(t, n=150):
    t = " ".join(str(t or "").split())
    return t if len(t) <= n else t[: n - 1].rsplit(" ", 1)[0] + "…"


CAMPOS_JUGADOR = ["id", "equipo", "lado", "jugador", "posicion", "duda", "baja", "p_titular", "tiros_puerta", "p_tiro_puerta",
                  "p_2_tiros_puerta", "p_anota", "atajadas", "p_atajadas_mas_2_5", "p_atajadas_mas_3_5"]
CLUBES_GRANDES = {"Real Madrid", "Barcelona", "Atlético de Madrid", "Manchester City", "Manchester United", "Liverpool",
                  "Arsenal", "Chelsea", "Tottenham", "Bayern Múnich", "Borussia Dortmund", "Paris Saint-Germain", "PSG",
                  "Juventus", "Inter de Milán", "AC Milan", "Milan", "Napoli", "Roma", "Club America", "América",
                  "Chivas", "Cruz Azul", "Tigres UANL", "Monterrey", "Pumas UNAM", "Benfica", "Porto", "Ajax",
                  "Inter Miami", "Al-Nassr", "Al-Hilal", "Flamengo", "Boca Juniors", "River Plate"}


def equipos(partido):
    a, _, b = partido.partition(" – ")
    return a.strip(), b.strip()


def resultado_corto(r):
    """Fila de resultados para el sitio: lo que daba el modelo, lo que pasó y si se cumplió la recomendación."""
    loc, vis = equipos(r["partido"])
    nombre = {"Local": loc, "Visitante": vis, "Empate": "Empate"}
    fav = nombre.get(r.get("favorito"), r.get("favorito"))
    return {"partido_id": r.get("partido_id"), "fecha": r["fecha"], "liga": r["liga"], "partido": r["partido"], "local": loc, "visitante": vis,
            "marcador": r.get("marcador"), "p_local": r.get("p_local"), "p_empate": r.get("p_empate"),
            "p_visita": r.get("p_visita"), "resultado": r.get("resultado"), "real": nombre.get(r.get("resultado")),
            "favorito": fav, "p_favorito": r.get("p_favorito"), "acierto": r.get("acierto"),
            "recomendacion": r.get("recomendacion"), "p_recomendacion": r.get("p_recomendacion"),
            "recomendacion_ok": r.get("recomendacion_ok")}


HIST_DIA = WEB / "herramientas" / "historial_dia_futbol.json"  # anotadores previstos y reales de cada día


def _num(v, d=1):
    return None if v is None or v != v else round(float(v), d)


def detalle_futbol(r, dia, hist, R):
    """Lo que el modelo esperaba y lo que pasó en cada estadística, los anotadores y los pronósticos
    publicados antes del partido (≥ 60%), cada uno con su ✓ o ✗."""
    from liquidar import liquidar
    d = {"goles": [_num(r.get("goles_esperados")), r.get("goles")],
         "amarillas": [_num(r.get("ama_esperado")), _num(r.get("ama_real"), 0)],
         "tiros_puerta": [_num(r.get("tap_esperado")), _num(r.get("tap_real"), 0)],
         "corners": [_num(r.get("cor_esperado")), _num(r.get("cor_real"), 0)],
         "p_mas_2_5": r.get("p_mas_2_5"), "mas_2_5": r.get("mas_2_5"), "p_ambos": r.get("p_ambos"), "ambos": r.get("ambos")}
    if dia:
        d["anotadores_previstos"] = dia.get("anotadores_previstos")
        d["anotadores_reales"] = dia.get("anotadores_reales")
    h = hist.get(r["partido_id"])
    if isinstance(h, dict):
        picks = []
        for s in h["sel"]:
            est = liquidar({"dep": "futbol", "partido_id": r["partido_id"], "local": h["local"], "visitante": h["visitante"],
                            "grupo": s["grupo"], "mercado": s["mercado"]}, R)
            if est in ("acierto", "fallo"):
                picks.append({"grupo": s["grupo"], "mercado": s["mercado"], "prob": s["prob"], "ok": est == "acierto"})
        d["pronosticos"] = picks
    return d


def semana_resultados(t):
    """Partidos ya evaluados de los últimos 7 días (hoy incluido), del más reciente al más viejo."""
    desde = (t.date() - timedelta(days=7)).isoformat()
    # historial de «día anterior» (dia.json solo trae ayer): anotadores previstos y reales
    dias = {r["id"]: r for r in (json.loads(HIST_DIA.read_text(encoding="utf-8")) if HIST_DIA.exists() else [])}
    for r in leer("dia.json") if (DASH / "dia.json").exists() else []:
        dias[r["id"]] = {k: r.get(k) for k in ("id", "fecha", "anotadores_previstos", "anotadores_reales")}
    dias = {k: v for k, v in dias.items() if (v.get("fecha") or "") >= desde}
    HIST_DIA.write_text(json.dumps(list(dias.values()), ensure_ascii=False), encoding="utf-8")
    hist = json.loads((WEB / "herramientas" / "historial_mercados.json").read_text(encoding="utf-8")) \
        if (WEB / "herramientas" / "historial_mercados.json").exists() else {}
    from liquidar import Reales
    R = Reales()
    # dia.json usa la fecha del Reino Unido en el id; evaluados, desde el 24-nov-2026, la local: se cruzan por
    # liga|local|visitante + la fecha local que dia.json guarda en "fecha"
    por_local = {k.rsplit("|", 1)[0] + "|" + (v.get("fecha") or ""): v for k, v in dias.items()}
    from liquidar import liquidar
    hmejor = json.loads(HIST_MEJOR.read_text(encoding="utf-8")) if HIST_MEJOR.exists() else {}
    filas = []
    for r in leer("evaluados.json"):
        if r.get("fecha", "") < desde:
            continue
        f = resultado_corto(r)
        # pronóstico principal (24-nov-2026): el «Mejor pronóstico» que se publicó en Partidos; los partidos de
        # antes de que existiera se califican con la recomendación del modelo
        mj = hmejor.get(r["partido_id"])
        if mj:
            est = liquidar({"dep": "futbol", "partido_id": r["partido_id"], **mj}, R)
            f["principal"] = {"mercado": mj["mercado"], "prob": mj["prob"], "estado": est, "tipo": "mejor"}
        elif r.get("recomendacion"):
            ok = r.get("recomendacion_ok")
            f["principal"] = {"mercado": r["recomendacion"], "prob": r.get("p_recomendacion"), "tipo": "modelo",
                              "estado": "pendiente" if ok is None else "acierto" if ok else "fallo"}
        f["detalle"] = detalle_futbol(r, dias.get(r["partido_id"]) or por_local.get(r["partido_id"]), hist, R)
        filas.append(f)
    filas.sort(key=lambda r: (r["fecha"], r["liga"] in LIGAS_PRINCIPALES, r["p_favorito"] or 0), reverse=True)
    return filas


def portada(semana, t):
    """Lo público de la portada: el resultado emblemático del día anterior y la tabla de récords.
    Emblemático: liga principal y club grande primero, luego que la recomendación se haya cumplido."""
    hoy = t.date().isoformat()
    previos = [r for r in semana if r["fecha"] < hoy]
    if not previos:
        return None
    dia = max(r["fecha"] for r in previos)
    del_dia = [r for r in previos if r["fecha"] == dia]
    grande = lambda r: r["local"] in CLUBES_GRANDES or r["visitante"] in CLUBES_GRANDES
    peso = lambda r: (r["liga"] in LIGAS_PRINCIPALES) * 2 + grande(r) * 3 + (r["recomendacion_ok"] or 0) + (r["p_favorito"] or 0)
    emblema = max(del_dia, key=peso)
    destacados = sorted(del_dia, key=peso, reverse=True)[:3]  # la cintilla de la portada
    filas = records_portada(t)
    # «resultados» lo lee la portada nueva (con el fallo); «aciertos» queda solo con aciertos para la versión anterior
    return {"dia": dia, "emblematico": emblema, "destacados": destacados, "resultados": filas,
            "aciertos": [f for f in filas if not f.get("fallo")]}


def _fila_usa(r, acierto=True):
    """Un juego de NBA/NFL/NHL/MLB/LMP/NCAA como fila de la tabla de récords. Se muestra «visitante @ local»
    (como el marcador, que viene visitante-local), así que local/visitante van en ese orden."""
    if acierto and r.get("rec_acierto") == 1 and r.get("rec_mercado"):
        merc, prob = r["rec_mercado"], r.get("rec_prob")
    elif acierto and r.get("acierto_ganador") == 1:
        merc, prob = f"Gana {r['ganador_previsto']}", r.get("prob_ganador_previsto")
    elif not acierto and r.get("rec_acierto") == 0 and r.get("rec_mercado"):
        merc, prob = r["rec_mercado"], r.get("rec_prob")
    elif not acierto and r.get("acierto_ganador") == 0:
        merc, prob = f"Gana {r['ganador_previsto']}", r.get("prob_ganador_previsto")
    else:
        return None
    if prob is None:
        return None
    p_vis = r["prob_ganador_previsto"] if r.get("ganador_previsto") == r["visitante"] else 1 - (r.get("prob_ganador_previsto") or 0.5)
    pts = "carreras" if r["liga"] in ("MLB", "LMP", "LMB") else "goles" if r["liga"] == "NHL" else "puntos"
    real = f"Final {r['marcador']}"
    if "más de" in merc.lower() or "menos de" in merc.lower():
        eq = merc.split(":")[0] if ":" in merc else None
        try:
            vis, loc = (int(x) for x in r["marcador"].split("-"))
        except (ValueError, AttributeError):
            vis = loc = None
        if eq in (r["local"], r["visitante"]) and vis is not None:  # total de un equipo
            real = f"{eq} hizo {loc if eq == r['local'] else vis} {pts}"
        elif r.get("total_real") is not None:
            real = f"Hubo {int(r['total_real'])} {pts}"
    return {"fecha": r["fecha"], "liga": r["liga"], "local": r["visitante"], "visitante": r["local"], "sep": "@",
            "marcador": r["marcador"], "resultado": "Local" if r.get("ganador_real") == r["visitante"] else "Visitante",
            "p_local": round(p_vis, 4), "p_empate": 0, "p_visita": round(1 - p_vis, 4), "tipo": "Recomendación",
            "acierto": merc, "prob": round(prob, 4), "real": real, **({} if acierto else {"fallo": True})}


def records_portada(t):
    """Tabla «Nuestros resultados» (8-dic-2026, pedido del usuario): del día anterior, 4 aciertos de fútbol,
    4 de los otros deportes y 1 fallo (el pronóstico con más probabilidad que no se cumplió, de cualquiera)."""
    from aciertos import aciertos, ultimo_dia, fallo_futbol
    dia = (t.date() - timedelta(days=1)).isoformat()
    try:
        usa = [r for r in resultados_usa(t) if r["fecha"] == dia] if (USA / "juegos.json").exists() else []
    except Exception as ex:
        print(f"(sin resultados de otros deportes para la portada: {ex})")
        usa = []
    fut = aciertos(t, LIGAS_PRINCIPALES, n=8, dia=dia)
    if not fut and not usa:  # ayer no hubo nada: el último día con partidos de fútbol
        dia = ultimo_dia(t)
        fut = aciertos(t, LIGAS_PRINCIPALES, n=8, dia=dia) if dia else []
    ok_usa = [f for f in (_fila_usa(r) for r in usa) if f]
    ok_usa.sort(key=lambda f: (f["liga"] in LIGAS_USA_PRINCIPALES, f["prob"]), reverse=True)
    # mitad y mitad; si un lado no completa 4, el otro llena hasta 8
    n_f = min(len(fut), max(4, 8 - len(ok_usa)))
    n_u = min(len(ok_usa), 8 - n_f)
    filas = fut[:n_f] + ok_usa[:n_u]
    fallos = [f for f in [fallo_futbol(dia)] + [_fila_usa(r, acierto=False) for r in usa] if f]
    if fallos:
        filas.append(max(fallos, key=lambda f: f["prob"]))
    return filas


# ---------------------------------------------------------------- NBA, NFL, NHL, MLB, LMP y NCAA (solo plan VIP)
# Salen de deportes/dashboard_datos (skill deportes-predictor). Se suben a datos/usa/, que solo lee el plan VIP.
USA = Path(os.environ.get("DEPORTES_DIR", r"C:\Users\cesar\Documents\Pronosticos Futbol\deportes\dashboard_datos"))
HIST_USA = WEB / "herramientas" / "historial_usa.json"  # resultados de días anteriores (dia.json solo trae ayer)
LIGAS_USA_PRINCIPALES = {"NBA", "NFL", "NHL", "MLB", "LMP"}
GRUPOS_PARLAY_USA = {"Ganador", "Hándicap", "Total de puntos", "Total de goles", "Puntos por equipo"}
CAMPOS_JUEGO = ["id", "liga", "fecha", "hora", "local", "visitante", "p_local", "p_visita", "pts_local", "pts_visita",
                "total", "linea_justa", "total_justo", "momio_justo_local", "momio_justo_visita", "favorito", "p_favorito",
                "contexto", "spread", "total_mercado", "ml_local", "ml_visita", "esc1_marcador", "esc1_prob",
                "p_holgado", "p_cerrado", "rec_mercado", "rec_prob"]
CAMPOS_RES_USA = ["id", "liga", "fecha", "partido", "local", "visitante", "marcador", "ganador_previsto",
                  "prob_ganador_previsto", "ganador_real", "acierto_ganador", "rec_mercado", "rec_prob", "rec_acierto",
                  "total_previsto", "total_real", "margen_previsto", "margen_real", "ats_pick", "ats_acierto"]


def leer_usa(nombre, defecto=None):
    p = USA / nombre
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else defecto


def local_mx(inicio):
    """'2026-11-22T20:30Z' -> ('2026-11-22', '14:30') en hora de la Ciudad de México."""
    d = datetime.fromisoformat(inicio.replace("Z", "+00:00")).astimezone(MX)
    return d.date().isoformat(), d.strftime("%H:%M")


def resultados_usa(t):
    """Últimos 7 días: junta lo guardado con dia.json (ayer) y semana.json (semana anterior)."""
    hist = {r["id"]: r for r in (json.loads(HIST_USA.read_text(encoding="utf-8")) if HIST_USA.exists() else [])}
    for r in (leer_usa("semana.json", []) or []) + (leer_usa("dia.json", []) or []):
        hist[r["id"]] = {k: r.get(k) for k in CAMPOS_RES_USA}
    desde = (t.date() - timedelta(days=8)).isoformat()
    filas = sorted((r for r in hist.values() if r["fecha"] >= desde), key=lambda r: (r["fecha"], r["liga"]), reverse=True)
    HIST_USA.write_text(json.dumps(filas, ensure_ascii=False), encoding="utf-8")
    hasta = (t.date() - timedelta(days=7)).isoformat()
    return [r for r in filas if r["fecha"] >= hasta]


def construir_usa(t):
    if not (USA / "juegos.json").exists():
        print(f"(sin datos de NBA/NFL en {USA}: se omiten)")
        return {}
    juegos = []
    for j in leer_usa("juegos.json"):
        if j.get("inicio"):
            j = {**j}
            j["fecha"], j["hora"] = local_mx(j["inicio"])
        if por_jugar(j, t):
            juegos.append({k: redondear(j.get(k)) for k in CAMPOS_JUEGO})
    juegos.sort(key=lambda j: (j["fecha"], j["hora"] or ""))
    por_id = {j["id"]: j for j in juegos}
    mercados = []
    for m in leer_usa("mercados.json", []):
        j = por_id.get(m["id"])
        if not j:
            continue
        mercados.append({"id": m["id"], "liga": j["liga"], "fecha": j["fecha"], "hora": j["hora"],
                         "partido": f"{j['visitante']} @ {j['local']}", "grupo": m["grupo"], "mercado": m["mercado"],
                         "prob": redondear(m["prob"]), "base": redondear(m.get("base")),
                         "cuota_justa": redondear(m.get("cuota_justa")), "cuota": m.get("cuota")})
    _ana_u = {r.get("id"): r for r in leer_usa("analisis.json", []) if r.get("tipo") == "partido"}

    def _lectura_u(s):
        a = _ana_u.get(s["id"], {})
        if a.get("titular"):
            return _corta(a["titular"])
        j = por_id.get(s["id"], {})
        return f"Marcador esperado {j.get('pts_local')} a {j.get('pts_visita')}." if j.get("pts_local") is not None else ""
    pls = parlays_del_dia("usa", t, lambda: parlays(mercados, set(por_id), t, GRUPOS_PARLAY_USA, LIGAS_USA_PRINCIPALES,
                                                     detalle=hacer_detalle(mercados, CAJAS_USA, _lectura_u)))
    hoy = t.date().isoformat()
    analisis = [r for r in leer_usa("analisis.json", []) if r.get("tipo") == "clave"
                or (r.get("id") in por_id and r.get("fecha", hoy) >= hoy)]
    for r in analisis:  # sin textos sobre cuándo se escribió: el sitio no habla de horarios
        if r.get("tipo") == "clave" and r.get("titulo") == "Cómo leerlo":
            r["texto"] = "Tabla, racha, descanso, enfrentamientos previos, el modelo y las bajas del reporte de ESPN. Las bajas cambian hasta poco antes del juego. Son probabilidades, no consejos de apuesta."
    # fecha de las noticias (24-nov-2026, a pedido del usuario): solo el día, nunca la hora
    fa = USA / "analisis.json"
    if fa.exists():
        d = datetime.fromtimestamp(fa.stat().st_mtime)
        mes = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][d.month - 1]
        revisado = f"{d.day} {mes} {d.year}"
        for r in analisis:
            if r.get("tipo") != "clave":
                r["revisado"] = revisado
    return {
        "usa/juegos.json": juegos,
        "usa/mercados.json": [{k: v for k, v in m.items() if k not in ("liga", "fecha", "hora", "partido")} for m in mercados],
        "usa/parlays.json": {"fecha": hoy, "parlays": pls},
        "usa/analisis.json": analisis,
        "usa/resultados.json": resultados_usa(t),
        "usa/fiabilidad.json": leer_usa("fiabilidad.json", []),
        "usa/posiciones.json": [{k: v for k, v in r.items() if k not in ("clave", "abr")} for r in leer_usa("posiciones.json", [])],
        "usa/props.json": _props_usa(por_id),
        "usa/tendencias.json": _tendencias_usa(por_id),
    }


def _tendencias_usa(por_id):
    """Últimos 10 juegos de cada equipo con juego por jugar (Tendencias de otros deportes, 6-dic-2026)."""
    try:
        import tendencias_usa
        datos = Path(os.environ.get("DEPORTES_DATA_DIR", USA.parent.parent / "deportes_data"))
        return tendencias_usa.construir(leer_usa("juegos.json", []), set(por_id), datos)
    except Exception as ex:
        print(f"(sin tendencias de otros deportes: {ex})")
        return {"equipos": {}}


def _props_usa(por_id):
    """6-dic-2026: apartado «Props» (VIP). Props de jugador de NBA, NHL y NFL con sus últimos 10 juegos."""
    try:
        import props_usa
        datos = Path(os.environ.get("DEPORTES_DATA_DIR", USA.parent.parent / "deportes_data"))
        return props_usa.construir(leer_usa("mercados.json", []), por_id, datos)
    except Exception as ex:
        print(f"(sin props de jugadores: {ex})")
        return {"stats": {}, "jugadores": []}


# «Mejor pronóstico» de la tabla de Partidos (24-nov-2026). Candidatos: resultado, doble oportunidad, goles, goles por
# equipo, ambos marcan, tiros a puerta, córners, amarillas y tiros a puerta por jugador, entre 55% y 85%. Gana el de
# mayor prob + (prob − frecuencia de la liga), prefiriendo los que superan a la liga por 3+ puntos: en el
# walk-forward de 2025-26 (backtest_dump/mercados_*.csv, mercados de totales) acertó 75% con +8.6 puntos sobre la
# frecuencia de la liga, contra 67% del criterio de solo ventaja; todos esos grupos salen calibrados (±1 punto). Jugadores: solo «1 o más tiros a puerta», titular probable ≥ 80%, y la frecuencia
# real de su posición (evaluacion_jugadores.json) como base.
GRUPOS_MEJOR = {"Resultado", "Doble oportunidad", "Goles", "Goles por equipo", "Ambos marcan", "Tiros a puerta",
                "Córners", "Amarillas", "Hándicap", "1er tiempo", "2º tiempo", "Córners por equipo"}  # 25-nov-2026: + hándicap y mitades (pedido del usuario)
MEJOR_MIN, MEJOR_MAX, TITULAR_MIN, VENTAJA_MIN = 0.55, 0.85, 0.8, 0.03
# 3-dic-2026: los de goles necesitan 70%. Walk-forward con esta misma regla: de 65 a 70% acertaron 56% (132 casos,
# prometían 68%); con el mínimo, goles 78.9% vs 78.9% y el acierto total sube de 76.2% a 76.5%.
MEJOR_MIN_GRUPO = {"Goles": 0.70}


def mejor_pronostico(mercados, ids, jugadores):
    base_pos = {r["posicion"]: r["tiro_puerta"] for r in leer("evaluacion_jugadores.json")
                if r.get("tiro_puerta") is not None and r["posicion"] not in ("Todas", "Portero")} \
        if (DASH / "evaluacion_jugadores.json").exists() else {}
    jug = {str(j.get("jid")): j for j in jugadores}
    mejor = {}
    for m in mercados:
        if m["id"] not in ids or not (max(MEJOR_MIN, MEJOR_MIN_GRUPO.get(m["grupo"], 0)) <= m["prob"] <= MEJOR_MAX):
            continue
        base = m.get("base")
        if m["grupo"] == "Jugadores":
            # sel = "<id>|j:<pid>:<código>"; solo 1+ tiros a puerta
            if not m["mercado"].endswith("1 o más tiros a puerta (si es titular)"):
                continue
            pid = m["sel"].split("|j:")[1].split(":")[0]
            j = jug.get(f"{m['id']}|{pid}")
            if not j or (j.get("p_titular") or 0) < TITULAR_MIN or j.get("posicion") not in base_pos:
                continue
            base = base_pos[j["posicion"]]
        elif m["grupo"] not in GRUPOS_MEJOR or base is None:
            continue
        # primero los que superan a la liga por 3+ puntos (75% de acierto y +8.6 sobre la base en el backtest)
        s = (m["prob"] - base >= VENTAJA_MIN, 2 * m["prob"] - base)
        if m["id"] not in mejor or s > mejor[m["id"]][0]:
            mejor[m["id"]] = (s, m)
    return {k: v[1] for k, v in mejor.items()}


HIST_MEJOR = WEB / "herramientas" / "historial_mejor.json"  # «Mejor pronóstico» publicado antes de cada partido


def guardar_mejor(partidos, mejor, t):
    """Guarda el «Mejor pronóstico» de cada partido por jugar con la clave de evaluados (liga|local|visitante|fecha);
    la última publicación antes del inicio es la que cuenta en Resultados. Conserva 14 días."""
    hist = json.loads(HIST_MEJOR.read_text(encoding="utf-8")) if HIST_MEJOR.exists() else {}
    for p in partidos:
        m = mejor.get(p["id"])
        if not m or not p.get("clave"):
            continue
        if p.get("hora"):  # nunca reescribir después del inicio
            ini = datetime.fromisoformat(f"{p['fecha']}T{p['hora']}").replace(tzinfo=MX)
            if ini <= t:
                continue
        x = {"local": p["local"], "visitante": p["visitante"], "grupo": m["grupo"], "mercado": m["mercado"],
             "prob": round(m["prob"], 4)}
        if m["grupo"] == "Jugadores":
            x["pid"] = m["sel"].split("|j:")[1].split(":")[0]
        hist[f"{p['clave']}|{p['fecha']}"] = x
    desde = (t.date() - timedelta(days=14)).isoformat()
    hist = {k: v for k, v in hist.items() if k[-10:] >= desde}
    HIST_MEJOR.write_text(json.dumps(hist, ensure_ascii=False), encoding="utf-8")


def construir():
    t = ahora()
    partidos = [r for r in leer("partidos.json") if por_jugar(r, t)]
    ids = {r["id"] for r in partidos}
    jugadores = [{**{k: redondear(j.get(k)) for k in CAMPOS_JUGADOR}, "pid": str(j.get("jid", "")).split("|")[-1]}
                 for j in leer("jugadores.json") if j["id"] in ids]
    mercados_todos = leer("mercados.json")
    try:
        from casas import leer_cache
        momios = leer_cache()
    except Exception as ex:
        print(f"(sin momios de Caliente/Playdoit: {ex})")
        momios = {}
    for m in mercados_todos:
        for k, v in momios.get(m.get("sel"), {}).items():
            if k in CASAS:
                m[k] = v
    mejor = mejor_pronostico(mercados_todos, ids, leer("jugadores.json"))
    guardar_mejor(partidos, mejor, t)  # antes de armar Resultados, que lo liquida
    semana = semana_resultados(t)
    partidos = [{k: redondear(r.get(k)) for k in CAMPOS_PARTIDO} for r in sorted(partidos, key=lambda r: (r["fecha"], r["hora"] or ""))]
    for r in partidos:
        m = mejor.get(r["id"])
        if m:
            r["recomendacion"], r["p_recomendacion"] = m["mercado"], round(m["prob"], 4)
            r.update({f"rec_{k}": m[k] for k in CASAS if m.get(k)})
    try:  # guarda amarillas, tiros, córners y goles antes del partido para liquidarlos en la tabla de récords
        from aciertos import guardar_previas
        guardar_previas(leer("partidos.json"), mercados_todos, t)
    except Exception as ex:
        print(f"(no se guardaron los pronósticos previos: {ex})")
    mercados = [{**{k: redondear(m.get(k)) for k in ("id", "grupo", "mercado", "prob", "base", "cuota_justa", "cuota")},
                 **{k: m[k] for k in CASAS if m.get(k)}}
                for m in mercados_todos if m["id"] in ids and m["grupo"] in GRUPOS]
    _ana = {(a.get("liga"), a.get("local"), a.get("visitante")): a for a in (leer("analisis.json") if (DASH / "analisis.json").exists() else [])
            if a.get("tipo") in ("partido", "previa")}
    _par = {p["id"]: p for p in leer("partidos.json")}

    def _lectura(s):
        p = _par.get(s["id"], {})
        a = _ana.get((p.get("liga"), p.get("local"), p.get("visitante")), {})
        if a.get("titular"):
            return _corta(a["titular"])
        if p.get("goles_local") is not None:
            return f"El modelo espera {p['goles_local']:.1f} goles de {p['local']} y {p['goles_visita']:.1f} de {p['visitante']}."
        return ""
    # picks de jugador en los parlays: solo con titularidad probable de 80% o más (como el «Mejor pronóstico»)
    _tit = {str(j.get("jid")): (j.get("p_titular") or 0) for j in leer("jugadores.json")}
    _ok = lambda m: m["grupo"] != "Jugadores" or _tit.get(m["id"] + "|" + m["sel"].split("|j:")[1].split(":")[0], 0) >= TITULAR_MIN
    _liga = {p["id"]: p.get("liga") for p in leer("partidos.json")}
    _det = hacer_detalle(mercados_todos, CAJAS_FUTBOL, _lectura)
    for m in mercados_todos:   # índice de fragilidad (aguante si el débil anota primero)
        q = _par.get(m["id"], {})
        try:
            m["aguante"] = FR.aguante(m["sel"].split("|", 1)[1], m["prob"], q.get("goles_local"), q.get("goles_visita"),
                                      q.get("p_local_aj"), q.get("p_visita_aj"))
        except Exception:
            m["aguante"] = None
    _cand = lambda f: [m for m in mercados_todos if _ok(m) and f(_liga.get(m["id"]) or m.get("liga") or "")]
    pls = parlays_del_dia("futbol", t, lambda: parlays(_cand(del_dia_ok), ids, t, detalle=_det))
    # parlays por categoría: también se congelan con la primera corrida que logra armarlos
    por_cat = {c: parlays_del_dia(f"futbol_{c}", t, lambda c=c: parlays(_cand(lambda l: categoria(l) == c), ids, t, detalle=_det))
               for c in PARLAYS_CATEGORIA}
    hoy = t.date().isoformat()
    meta = {"actualizado": t.isoformat(timespec="minutes"), "partidos": len(partidos), "desde": hoy}
    archivos = {
        "web/meta.json": meta,
        "web/partidos.json": partidos,
        "web/mercados.json": mercados,
        "web/parlays.json": {"fecha": hoy, "parlays": pls},
        "web/rendimiento.json": leer("rendimiento.json"),
        "web/resultados.json": semana,
        "web/jugadores.json": jugadores,
        "web/posiciones.json": [{k: v for k, v in r.items() if k != "clave"} for r in leer("posiciones.json")] if (DASH / "posiciones.json").exists() else [],
        "privado/parlays.json": {"fecha": hoy, "parlays": pls},
        **{ruta: {"fecha": hoy, "parlays": por_cat[c]} for c, ruta in PARLAYS_CATEGORIA.items()},
    }
    # 6-dic-2026: forma de cada equipo (últimos 5 y temporada actual contra la anterior) y apartado de tendencias
    try:
        import equipos as eqs
        archivos["web/equipos.json"] = eqs.equipos(DASH.parent, [r for r in leer("partidos.json") if r["id"] in ids])
        archivos["web/tendencias.json"] = eqs.tendencias(DASH.parent, t.date())
    except Exception as ex:
        print(f"(sin forma de equipos ni tendencias: {ex})")
    pt = portada(semana, t)
    if pt:
        archivos["publico/portada.json"] = pt  # bucket público: la portada lo lee sin cuenta
    if (DASH / "analisis.json").exists():
        # sin textos sobre cuándo se actualiza: el sitio no habla de horarios ni del dashboard
        # y sin partidos de días anteriores: solo lo de hoy (jugado o por jugar) y lo que viene
        archivos["web/analisis.json"] = [
            r for r in leer("analisis.json")
            if not (r.get("tipo") == "clave" and "ctualiza" in (r.get("texto") or ""))
            and not (r.get("tipo") in ("partido", "previa") and (r.get("fecha") or hoy) < hoy)
        ]
    return archivos


# 9-dic-2026 (pedido del usuario): partidos, análisis, resultados y posiciones de divisiones inferiores no son para el
# plan Básica. Esas filas salen de web/<archivo>.json y van a inferiores/<archivo>.json, que el bucket solo deja leer
# a Avanzada y VIP (supabase/schema.sql, 4b4); la app une los dos archivos para esos planes (js/app.js, datos()).
SEPARAR_INFERIORES = ("partidos", "mercados", "analisis", "resultados", "posiciones", "jugadores", "rendimiento", "equipos")


def separar_inferiores(arch):
    if "web/partidos.json" not in arch:
        return
    liga_id = {p["id"]: p.get("liga") for p in arch["web/partidos.json"]}
    def liga(r):
        return r.get("liga") or liga_id.get(r.get("id")) or ""
    n = 0
    for nombre in SEPARAR_INFERIORES:
        ruta = f"web/{nombre}.json"
        if ruta not in arch:
            continue
        d = arch[ruta]
        if isinstance(d, dict):  # equipos: {equipo: {"liga": ...}}
            inf = {k: v for k, v in d.items() if categoria((v or {}).get("liga") or "") == "inferiores"}
            arch[ruta] = {k: v for k, v in d.items() if k not in inf}
        else:
            inf = [r for r in d if categoria(liga(r)) == "inferiores"]
            arch[ruta] = [r for r in d if categoria(liga(r)) != "inferiores"]
        arch[f"inferiores/{nombre}.json"] = inf  # siempre, aunque vaya vacío, para no dejar datos viejos
        n += len(inf)
    print(f"divisiones inferiores aparte (Avanzada y VIP): {n} filas")


def escribir_demo(archivos):
    for ruta, datos in archivos.items():
        if ruta.startswith("privado/"):
            ruta = "web/prueba-parlays.json"  # en local la prueba lee esta copia
        carpeta = ruta.split("/")[0]
        partes = ruta.split("/")
        if partes[0] == "publico" and len(partes) > 2:  # 13-dic-2026: publico/<sub>/x.json conserva su carpeta
            destino = DEMO.joinpath(*partes[1:])       # (antes pisaba datos-demo/parlays.json con la evaluación NHL)
        else:
            destino = (DEMO / carpeta if carpeta in ("usa", "inferiores") else DEMO) / Path(ruta).name
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  {destino.name:24} {destino.stat().st_size:>9,} bytes")


def subir(archivos):
    import requests
    url, llave = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not llave:
        sys.exit("Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.")
    for ruta, datos in archivos.items():
        cuerpo = json.dumps(datos, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        # publico/* va al bucket público "publico" (portada sin cuenta); lo demás al privado "datos"
        bucket, objeto = ("publico", ruta.split("/", 1)[1]) if ruta.startswith("publico/") else ("datos", ruta)
        r = requests.post(f"{url.rstrip('/')}/storage/v1/object/{bucket}/{objeto}", data=cuerpo, timeout=60,
                          headers={"Authorization": f"Bearer {llave}", "apikey": llave, "Content-Type": "application/json",
                                   "x-upsert": "true", "Cache-Control": "max-age=60"})
        estado = "ok" if r.ok else f"ERROR {r.status_code}: {r.text[:200]}"
        print(f"  {ruta:26} {len(cuerpo):>9,} bytes  {estado}")
        if not r.ok:
            sys.exit(1)



# 27-nov-2026 (pedido del usuario): los hándicaps se publican con su tipo entre paréntesis para que no se lean como
# otra cosa. Solo cambia el texto que ve el usuario; liquidar.py quita la etiqueta antes de calificar.
_HAND = re.compile(r" [+-]\d+(?:\.\d+)?$")
ETIQUETA_HAND = {"futbol": " (hándicap asiático)", "usa": " (hándicap)"}
_CLAVES_TEXTO = {"mercado", "seleccion", "recomendacion"}


def _etiquetar(x, et):
    if isinstance(x, dict):
        for k, v in x.items():
            if k in _CLAVES_TEXTO and isinstance(v, str) and _HAND.search(v):
                x[k] = v + et
            else:
                _etiquetar(v, et)
    elif isinstance(x, list):
        # cajas de los parlays: [título, mercado, prob]
        if len(x) == 3 and isinstance(x[0], str) and isinstance(x[1], str) and _HAND.search(x[1]):
            x[1] = x[1] + et
        else:
            for v in x:
                _etiquetar(v, et)


def etiquetar_handicaps(archivos):
    for ruta, datos in archivos.items():
        _etiquetar(datos, ETIQUETA_HAND["usa" if ruta.startswith("usa/") else "futbol"])

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--subir", action="store_true")
    ap.add_argument("--solo", choices=["futbol", "usa"], help="solo fútbol o solo NBA/NFL/NHL/MLB/NCAA (por defecto, los dos)")
    a = ap.parse_args()
    if not (a.demo or a.subir):
        ap.error("usa --demo, --subir o ambos")
    arch = {}
    if a.solo != "usa":
        arch.update(construir())
        print(f"Fútbol: {arch['web/meta.json']['partidos']} partidos, {len(arch['web/parlays.json']['parlays'])} parlays")
    if a.solo != "futbol":
        u = construir_usa(ahora())
        arch.update(u)
        if u:
            print(f"NBA/NFL/NHL/MLB/NCAA: {len(u['usa/juegos.json'])} juegos, {len(u['usa/parlays.json']['parlays'])} parlays, "
                  f"{len(u['usa/resultados.json'])} resultados")
    if a.solo != "futbol":  # 12-dic-2026 (pedido del usuario): evaluación de la NHL para un Excel vinculado (evaluacion_nhl.py)
        try:
            import evaluacion_nhl
            arch.update(evaluacion_nhl.construir())
        except Exception as ex:
            print(f"(evaluación NHL omitida: {ex})")
        try:  # hoja Datos del libro evaluador_nhl.xlsx (evaluador_nhl.py)
            import evaluador_nhl
            arch.update(evaluador_nhl.construir())
        except Exception as ex:
            print(f"(datos del evaluador NHL omitidos: {ex})")
    try:  # 13-dic-2026 (pedido del usuario): tabla del libro mejores_pronosticos.xlsx, vinculado con Power Query (mejores_excel.py)
        import mejores_excel
        arch.update(mejores_excel.construir())
    except Exception as ex:
        print(f"(mejores pronósticos para Excel omitidos: {ex})")
    if "publico/portada.json" in arch:  # 8-dic-2026: video de la portada, uno por semana (ver video_semana.py)
        try:
            import video_semana
            v = video_semana.semanal(ahora(), leer("partidos.json"), CLUBES_GRANDES, subir=a.subir)
        except Exception as ex:
            print(f"(video de la semana omitido: {ex})")
            v = video_semana.vigente() if "video_semana" in sys.modules else None
        if v:
            arch["publico/portada.json"]["video"] = v
    etiquetar_handicaps(arch)
    separar_inferiores(arch)
    if a.demo:
        escribir_demo(arch)
    if a.subir:
        subir(arch)
