"""Índice de fragilidad de una selección de fútbol (9-dic-2026, a pedido del usuario).

Las sorpresas grandes casi siempre empiezan igual: el débil anota primero (51.5% de los favoritos de 60%+ que no
ganaron, contra 14.1% cuando sí ganan; pronos-fut/datos/sorpresas/INFORME.md). El «aguante» de una selección es la
probabilidad de que se cumpla SI el débil anota primero: un «gana el favorito» se cae a 20-40%, un «más de 1.5 goles»
sube. Sirve para no amontonar en un parlay selecciones que dependen de que no pase lo mismo en varios partidos.

Cálculo: goles de Poisson con los goles esperados del modelo. Escenario: el débil va 1-0 cuando queda el 62% del
partido y el favorito empuja (sus goles esperados del resto ×1.25). Ajustado con 2,340 partidos en que el débil anotó
primero (favorito gana real / calculado por tramo de probabilidad del favorito: 33-45% 16.6/16.6, 45-55% 19.8/21.4,
55-65% 28.4/27.4, 65-75% 39.0/33.9, 75%+ 56.5/41.9 con solo 46 partidos). El aguante es la probabilidad publicada por
la razón condicional/incondicional del modelo. Mercados que no dependen del marcador (córners, tarjetas, tiros,
jugadores, medios tiempos): None.

Ojo: no es una ventaja. La probabilidad publicada ya incluye este escenario; el índice solo dice cuánto depende la
selección de que el débil no anote primero.
"""
import numpy as np
from math import exp, factorial

QUEDA = 0.62
EMPUJE = 0.25
N = 11
FRAGIL = 0.40      # aguante menor: selección frágil


def _pois(m):
    return np.array([exp(-m) * m ** k / factorial(k) for k in range(N)])


def _cumple(code, i, j):
    """Máscara booleana de marcadores finales (i local, j visitante) en que la selección se cumple; None si no aplica."""
    d = i - j
    simples = {"1": d > 0, "X": d == 0, "2": d < 0, "1X": d >= 0, "X2": d <= 0, "12": d != 0,
               "btts_si": (i > 0) & (j > 0), "btts_no": (i == 0) | (j == 0), "par": (i + j) % 2 == 0,
               "impar": (i + j) % 2 == 1, "gana_cero_1": (d > 0) & (j == 0), "gana_cero_2": (d < 0) & (i == 0)}
    if code in simples:
        return simples[code]
    if ":" not in code:
        return None
    k, v = code.split(":", 1)
    try:
        x = float(v)
    except ValueError:
        return None
    tabla = {"goles_mas": i + j > x, "goles_menos": i + j < x, "gl_mas": i > x, "gl_menos": i < x,
             "gv_mas": j > x, "gv_menos": j < x, "hc_l": d + x > 0, "hc_v": -d + x > 0}
    return tabla.get(k)


def razon(code, lam, mu, fav_local):
    """P(selección | el débil anota primero) / P(selección) según el modelo; None si no aplica."""
    if lam is None or mu is None or not (lam > 0 and mu > 0):
        return None
    i, j = np.indices((N, N))
    m = _cumple(code, i, j)   # empate no válido (dnb) no entra en parlays: None
    if m is None:
        return None
    M = np.outer(_pois(lam), _pois(mu))
    base = float(M[m].sum())
    lf, lv = (lam * QUEDA * (1 + EMPUJE), mu * QUEDA) if fav_local else (lam * QUEDA, mu * QUEDA * (1 + EMPUJE))
    R = np.outer(_pois(lf), _pois(lv))   # goles del resto del partido
    # marcador final = resto + 1 gol del débil
    fi, fj = (i, j + 1) if fav_local else (i + 1, j)
    mc = _cumple(code, fi, fj)
    cond = float(R[mc].sum())
    return cond / base if base > 1e-6 else None


def aguante(code, prob, lam, mu, p_local, p_visita):
    """Probabilidad de que la selección se cumpla si el débil (según el 1X2 publicado) anota primero."""
    if p_local is None or p_visita is None:
        return None
    r = razon(code, lam, mu, p_local >= p_visita)
    return None if r is None else float(np.clip(prob * r, 0.0, 1.0))


if __name__ == "__main__":
    # pruebas rápidas: favorito local de ~60%
    lam, mu = 1.9, 0.9
    g = aguante("1", 0.60, lam, mu, 0.60, 0.18)
    assert 0.15 < g < 0.40, g
    assert aguante("goles_mas:1.5", 0.70, lam, mu, 0.60, 0.18) > 0.70
    assert aguante("2", 0.18, lam, mu, 0.60, 0.18) > 0.18
    assert aguante("X2", 0.40, lam, mu, 0.60, 0.18) > 0.40
    assert aguante("cor_mas:9.5", 0.6, lam, mu, 0.6, 0.18) is None
    assert aguante("hc_l:-1.5", 0.35, lam, mu, 0.60, 0.18) < 0.2
    print("ok", round(g, 3))
