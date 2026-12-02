#!/usr/bin/env python3
"""
Estadísticas avanzadas desde el jugada a jugada → docs/<liga>/advanced.json

Un solo recorrido del PBP calcula:
  1. Canastas asistidas (2P / 3P) por jugador y equipo.
  2. Tiros de campo en los últimos 5 y 10 segundos de cada período.
  3. Transición vs. media cancha: es transición todo tiro, ida a la línea o pérdida que
     ocurre hasta TRANSITION_SECS después de un recupero o rebote defensivo propio, en el
     mismo período y sin cambio de posesión en el medio. El resto es media cancha.
  4. On-off por jugador (equipo con el jugador en cancha vs. en el banco): se guardan
     los acumulados "en cancha" y el total del equipo; la resta se hace en el navegador.
  5. Dúos y quintetos: minutos juntos, puntos a favor/en contra y sus componentes de
     posesión (FGA, FTA, OREB, TOV) para calcular el net rating en el navegador.

Las posesiones usan la fórmula del sitio: FGA + 0.44·FTA − OREB + TOV.

Igual que clutch_stats.py: el orden se reconstruye por período/reloj/NumAccion, el marcador
se rearma sumando canastas y un partido solo entra si coincide con el box score. Los
jugadores se identifican por (fecha, equipo, dorsal) contra el CSV de stats.

Usage:
    python advanced_stats.py argentina
    python advanced_stats.py argentina --season 2025-26
    python advanced_stats.py argentina --pbp ruta/al/pbp.csv
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime
from itertools import combinations
from pathlib import Path

from clutch_stats import (DOCS, LEAGUES, START_DATES, MIN_VALID_RATIO, ASSIST_GAP_SECS,
                          clock_secs, dorsal_map, load_box, norm, read_csv, to_int)

TRANSITION_SECS = 8        # ventana de transición tras recupero / rebote defensivo
VALID_TRACKING = 0.97      # fracción mínima del tiempo con 5 vs 5 identificados para el on-off
MIN_DUO_SECS = 600         # dúos y quintetos con menos tiempo juntos no se exportan
MIN_LINEUP_SECS = 300

# Tipo de evento -> (pts, es tiro de campo, es libre, convertido)
SHOTS = {
    "CANASTA-2P": (2, True, False, True), "CANASTA-3P": (3, True, False, True),
    "TIRO2-FALLADO": (0, True, False, False), "TIRO3-FALLADO": (0, True, False, False),
    "CANASTA-1P": (1, False, True, True), "TIRO1-FALLADO": (0, False, True, False),
}
OTHER = {"REBOTE-DEFENSIVO", "REBOTE-OFENSIVO", "PERDIDA", "RECUPERACION", "ASISTENCIA"}
SUBS = {"CAMBIO-JUGADOR-ENTRA", "CAMBIO-JUGADOR-SALE"}
SIDES = ("LOCAL", "VISITANTE")
OTHER_SIDE = {"LOCAL": "VISITANTE", "VISITANTE": "LOCAL"}

# Contadores de un tramo con los mismos 5 en cancha, desde la perspectiva del equipo
SEG_KEYS = ("secs", "pf", "pa", "fga", "fta", "oreb", "to", "dfga", "dfta", "doreb", "dto")
SEG_IDX = {k: i for i, k in enumerate(SEG_KEYS)}


def period_len(period: int) -> int:
    return 600 if period <= 4 else 300


def ordered_events(events: list[dict]):
    """(periodo, segundos_restantes, num, fila) en orden de juego, con cambios incluidos."""
    out = []
    for r in events:
        t = r["Tipo"]
        if t not in SHOTS and t not in OTHER and t not in SUBS:
            continue
        if r["Equipo_lado"] not in SIDES:
            continue
        period, left = to_int(r["Periodo"]), clock_secs(r["Tiempo"])
        if period is None or left is None:
            continue
        out.append((period, left, to_int(r["NumAccion"]) or 0, r))
    out.sort(key=lambda p: (p[0], -p[1], p[2]))
    return out


def analyze_game(events, game, roster, dorsals):
    """Devuelve dict con acumuladores del partido, o None si el marcador no cierra."""
    resolve_cache: dict = {}

    def resolve(side, name):
        key = (side, name)
        if key not in resolve_cache:
            dorsal = dorsals.get(key)
            team = game[side]
            resolve_cache[key] = roster.get((game["fecha"], norm(team), dorsal)) if dorsal is not None else None
        return resolve_cache[key]

    pl: dict[tuple, Counter] = defaultdict(Counter)    # (nombre, equipo) -> métricas
    tm = {s: Counter() for s in SIDES}                 # métricas del equipo (propias)
    duos: dict[tuple, list] = {}
    lineups: dict[tuple, list] = {}
    onoff_team = {s: Counter() for s in SIDES}         # total del equipo sobre tramos 5v5 válidos
    onoff_pl: dict[tuple, Counter] = defaultdict(Counter)

    score = {"LOCAL": 0, "VISITANTE": 0}
    courts = {"LOCAL": set(), "VISITANTE": set()}
    seg = {s: [0] * len(SEG_KEYS) for s in SIDES}
    seg_dirty = False
    valid_secs = total_secs = 0
    last_basket = {}                                   # lado -> [periodo, left, clave, ¿asistida?]
    start = {s: None for s in SIDES}                   # (periodo, left) del recupero / rebote def.
    cur = {s: None for s in SIDES}                     # tipo ('tr'/'hc') de la posesión en curso
    ast_total = ast_linked = 0

    by_period = defaultdict(list)
    for e in events:
        by_period[e[0]].append(e)
    last_period = max(by_period) if by_period else 0

    def flush():
        nonlocal seg_dirty
        if not seg_dirty:
            return
        if len(courts["LOCAL"]) == 5 and len(courts["VISITANTE"]) == 5:
            for s in SIDES:
                arr = seg[s]
                team = game[s]
                names = []
                for pname in courts[s]:
                    n = resolve(s, pname)
                    if n:
                        names.append(n)
                        c = onoff_pl[(n, team)]
                        for k, i in SEG_IDX.items():
                            c[k] += arr[i]
                for k, i in SEG_IDX.items():
                    onoff_team[s][k] += arr[i]
                if len(names) == 5:
                    names.sort()
                    for combo in [tuple(names)] + list(combinations(names, 2)):
                        store = lineups if len(combo) == 5 else duos
                        a = store.get((team, combo))
                        if a is None:
                            a = store[(team, combo)] = [0] * len(SEG_KEYS)
                        for i in range(len(SEG_KEYS)):
                            a[i] += arr[i]
        for s in SIDES:
            seg[s] = [0] * len(SEG_KEYS)
        seg_dirty = False

    def add_seg(side, own_pts, fga=0, fta=0, oreb=0, to=0):
        nonlocal seg_dirty
        o = OTHER_SIDE[side]
        a, b = seg[side], seg[o]
        a[1] += own_pts; b[2] += own_pts
        a[3] += fga; b[7] += fga
        a[4] += fta; b[8] += fta
        a[5] += oreb; b[9] += oreb
        a[6] += to; b[10] += to
        seg_dirty = True

    def bump(side, name, key, n=1):
        """Suma a jugador (si se identifica) y a equipo."""
        tm[side][key] += n
        if name:
            who = resolve(side, name)
            if who:
                pl[(who, game[side])][key] += n

    for period in range(1, last_period + 1):
        plen = period_len(period)
        evs = by_period.get(period, [])
        # Quinteto inicial del período: quienes entran con el reloj completo
        starters = {s: {r["Jugador"] for (_, left, _, r) in evs
                        if left == plen and r["Tipo"] == "CAMBIO-JUGADOR-ENTRA" and r["Equipo_lado"] == s}
                    for s in SIDES}
        flush()
        for s in SIDES:
            if len(starters[s]) >= 5:
                courts[s] = set(starters[s])
        prev = plen
        total_secs += plen

        def advance(to_left):
            nonlocal prev, valid_secs, seg_dirty
            dt = prev - to_left
            if dt > 0:
                if len(courts["LOCAL"]) == 5 and len(courts["VISITANTE"]) == 5:
                    valid_secs += dt
                    for s in SIDES:
                        seg[s][0] += dt
                    seg_dirty = True
                prev = to_left

        for _, left, _, row in evs:
            left = min(left, prev)
            advance(left)
            side, t, name = row["Equipo_lado"], row["Tipo"], row["Jugador"]
            other = OTHER_SIDE[side]

            if t in SUBS:
                flush()
                if t == "CAMBIO-JUGADOR-ENTRA":
                    courts[side].add(name)
                else:
                    courts[side].discard(name)
                continue

            if t in SHOTS:
                pts, is_fg, is_ft, made = SHOTS[t]
                three = t.startswith(("CANASTA-3", "TIRO3"))
                # ── Transición / media cancha ──
                start[other] = None
                cur[other] = None
                if cur[side] is None:
                    s0 = start[side]
                    cur[side] = "tr" if s0 and s0[0] == period and s0[1] - left <= TRANSITION_SECS else "hc"
                    start[side] = None
                kind = cur[side]
                if is_fg:
                    bump(side, name, f"{kind}_fga")
                else:
                    bump(side, name, f"{kind}_fta")
                if pts:
                    bump(side, name, f"{kind}_pts", pts)
                    score[side] += pts
                # ── Canastas asistidas ──
                if is_fg:
                    key2 = "t3c" if three else "t2c"
                    att = "t3i" if three else "t2i"
                    bump(side, name, att)
                    if made:
                        bump(side, name, key2)
                        last_basket[side] = [period, left, resolve(side, name), False, three]
                    # ── Últimos segundos ──
                    for secs in (5, 10):
                        if left <= secs:
                            bump(side, name, f"u{secs}_a")
                            if three:
                                bump(side, name, f"u{secs}_3a")
                            if made:
                                bump(side, name, f"u{secs}_m")
                                if three:
                                    bump(side, name, f"u{secs}_3m")
                add_seg(side, pts, fga=1 if is_fg else 0, fta=1 if is_ft else 0)
                continue

            if t == "ASISTENCIA":
                ast_total += 1
                lb = last_basket.get(side)
                if lb and not lb[3] and lb[0] == period and 0 <= lb[1] - left <= ASSIST_GAP_SECS:
                    lb[3] = True
                    ast_linked += 1
                    key = "a3" if lb[4] else "a2"
                    tm[side][key] += 1
                    if lb[2]:
                        pl[(lb[2], game[side])][key] += 1
                continue

            if t in ("REBOTE-DEFENSIVO", "RECUPERACION"):
                start[other] = None
                cur[other] = None
                start[side] = (period, left)
                cur[side] = None
            elif t == "REBOTE-OFENSIVO":
                start[other] = None
                cur[other] = None
                kind = cur[side] or "hc"
                bump(side, name, f"{kind}_oreb")
                add_seg(side, 0, oreb=1)
            elif t == "PERDIDA":
                cur[other] = None
                if cur[side] is None:
                    s0 = start[side]
                    kind = "tr" if s0 and s0[0] == period and s0[1] - left <= TRANSITION_SECS else "hc"
                else:
                    kind = cur[side]
                start[side] = None
                cur[side] = None
                bump(side, name, f"{kind}_to")
                add_seg(side, 0, to=1)

        advance(0)
        flush()

    rebuilt = (score["LOCAL"], score["VISITANTE"])
    return {
        "score": rebuilt, "pl": pl, "tm": tm, "duos": duos, "lineups": lineups,
        "onoff_team": onoff_team, "onoff_pl": onoff_pl,
        "tracking": valid_secs / total_secs if total_secs else 0,
        "ast": (ast_linked, ast_total),
    }


def build(box_rows, pbp_rows):
    games, roster = load_box(box_rows)
    pbp = defaultdict(list)
    for r in pbp_rows:
        pbp[(r["Fecha"], norm(r["Equipo_local"]), norm(r["Equipo_visitante"]))].append(r)

    # PJ de cada jugador y equipo, tomados del box
    pj_player: Counter = Counter()
    pj_team: Counter = Counter()
    for r in box_rows:
        if r["Nombre completo"] == "TOTALES":
            pj_team[r["Equipo"]] += 1
        elif (to_int(r["Segundos jugados"]) or 0) > 0:
            pj_player[(r["Nombre completo"], r["Equipo"])] += 1

    players: dict[tuple, Counter] = defaultdict(Counter)
    teams: dict[str, Counter] = defaultdict(Counter)
    duos: dict[tuple, list] = {}
    lineups: dict[tuple, list] = {}
    onoff_pl: dict[tuple, Counter] = defaultdict(Counter)
    onoff_tm: dict[str, Counter] = defaultdict(Counter)
    warnings = []
    expected = valid = onoff_valid = 0
    ast_linked = ast_total = 0

    for key, game in sorted(games.items()):
        final = game["final"]
        if final[0] is None or final[1] is None or 0 in final:
            continue
        expected += 1
        label = f"{game['fecha']} {game['LOCAL']} vs {game['VISITANTE']}"
        if key not in pbp:
            warnings.append(f"Sin jugada a jugada: {label}")
            continue
        events = ordered_events(pbp[key])
        res = analyze_game(events, game, roster, dorsal_map(pbp[key]))
        if res["score"] != final:
            warnings.append(f"Marcador del PBP {res['score']} != box {final}: {label}")
            continue
        valid += 1
        ast_linked += res["ast"][0]
        ast_total += res["ast"][1]

        for (n, e), c in res["pl"].items():
            players[(n, e)].update(c)
        for i, side in enumerate(SIDES):
            other = OTHER_SIDE[side]
            team, rival = game[side], game[other]
            for k, v in res["tm"][side].items():
                teams[team][k] += v
                teams[rival]["opp_" + k] += v
        if res["tracking"] < VALID_TRACKING:
            warnings.append(f"On-off: solo {res['tracking']:.0%} del tiempo con 5 vs 5 identificado: {label}")
            continue
        onoff_valid += 1
        for (n, e), c in res["onoff_pl"].items():
            onoff_pl[(n, e)].update(c)
        for side in SIDES:
            onoff_tm[game[side]].update(res["onoff_team"][side])
            onoff_tm[game[side]]["pj"] += 1
        for store, dest in ((res["duos"], duos), (res["lineups"], lineups)):
            for k, arr in store.items():
                a = dest.get(k)
                if a is None:
                    dest[k] = list(arr)
                else:
                    for i, v in enumerate(arr):
                        a[i] += v

    seg_out = lambda arr: dict(zip(SEG_KEYS, arr))
    names = set(players) | set(onoff_pl) | set(pj_player)
    data = {
        "criterio": {"transicion_seg": TRANSITION_SECS, "asistencia_seg": ASSIST_GAP_SECS},
        "partidos": {"total": expected, "validos": valid, "onoff": onoff_valid},
        "asistencias": {"vinculadas": ast_linked, "total": ast_total},
        "jugadores": [],
        "equipos": [],
        "duos": [],
        "quintetos": [],
    }
    for (n, e) in sorted(names):
        row = {"nombre": n, "equipo": e, "pj": pj_player[(n, e)]}
        row.update({k: v for k, v in players[(n, e)].items()})
        row.update({"on_" + k: v for k, v in onoff_pl[(n, e)].items()})
        data["jugadores"].append(row)
    for e in sorted(set(teams) | set(onoff_tm)):
        row = {"equipo": e, "pj": pj_team[e]}
        row.update(dict(teams[e]))
        row.update({"tot_" + k: v for k, v in onoff_tm[e].items()})
        data["equipos"].append(row)
    for (team, combo), arr in sorted(duos.items()):
        if arr[0] >= MIN_DUO_SECS:
            data["duos"].append({"equipo": team, "a": combo[0], "b": combo[1], **seg_out(arr)})
    for (team, combo), arr in sorted(lineups.items()):
        if arr[0] >= MIN_LINEUP_SECS:
            data["quintetos"].append({"equipo": team, "jugadores": list(combo), **seg_out(arr)})
    return data, warnings


def main() -> None:
    parser = argparse.ArgumentParser(description="Estadísticas avanzadas desde el PBP")
    parser.add_argument("liga", choices=LEAGUES)
    parser.add_argument("--season", default=None)
    parser.add_argument("--pbp", default=None)
    parser.add_argument("--output", default=None)
    args = parser.parse_args()

    slug = LEAGUES[args.liga]
    season_dir = DOCS / slug / "archive" / args.season if args.season else DOCS / slug
    box_path = season_dir / f"{slug}.csv"
    pbp_path = Path(args.pbp) if args.pbp else season_dir / f"{slug}_pbp.csv"
    output = Path(args.output) if args.output else season_dir / "advanced.json"

    if not box_path.exists() or not pbp_path.exists():
        print(f"Falta {box_path if not box_path.exists() else pbp_path}: no se actualiza {output.name}")
        return

    box_rows = read_csv(box_path)
    start = START_DATES.get((args.liga, args.season))
    if start:
        day = lambda s: datetime.strptime(s, "%d/%m/%Y")
        box_rows = [r for r in box_rows if day(r["Fecha"]) >= day(start)]

    data, warnings = build(box_rows, read_csv(pbp_path))
    if start:
        data["desde"] = start
    for w in warnings:
        print(f"AVISO  {w}")
    p = data["partidos"]
    a = data["asistencias"]
    print(f"Partidos válidos: {p['validos']}/{p['total']} · on-off: {p['onoff']} · "
          f"asistencias vinculadas: {a['vinculadas']}/{a['total']} · jugadores: {len(data['jugadores'])} · "
          f"dúos: {len(data['duos'])} · quintetos: {len(data['quintetos'])}")

    if p["total"] and p["validos"] < p["total"] * MIN_VALID_RATIO:
        print("ERROR: demasiados partidos sin PBP válido; se conserva el JSON anterior")
        sys.exit(1)

    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Escrito {output} ({output.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
