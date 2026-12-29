"""
Independent reference for a design of heat exchangers between streams (src/flowsheet/heat-network.js; proposal 0031, step A5), written from the definitions,
not from the JavaScript. It shares no code and no property data with the engine.

Another way of calculating: every exchanger is cut into many thin slices. In each slice both temperatures are read from the streams' tables of temperature
against heat; the smallest difference is the smallest over the slices, the area is the numerical integral of dq / (U dT) (the engine uses logarithmic means
between corners), and the heat across the pinch is counted slice by slice: heat given above the pinch minus heat taken above it. The heat still needed is the
sum over what no exchanger covers. The targets come from reference_heat_targets.py.

1. Two printed networks:
   - NPTEL, IIT Roorkee, Process Integration, module 5, lecture 28, "Application of PDM for MER HEN synthesis", Table 5.3 and Fig. 5.23,
     https://archive.nptel.ac.in/content/storage2/courses/103107094/module5/lecture3/lecture3.pdf (free course material; read 2026-12-29): 87 and 40 kW, 7 units,
     two split streams;
   - J. G. Mann, dissertation, Virginia Tech (1999), chapter 3, Example 2.1, Table 2.1 and Fig. 3.12, http://hdl.handle.net/10919/29336 (free to read; read
     2026-12-29): 1505 and 1375 kW, 7 units. Its temperatures are shifted by 10 K (smallest difference 20 K); here they are shifted back. (The text on page 3-27
     says 900 + 405 = 1305 and 1100 + 125 = 1225 kW; the table, Fig. 3.3 and Figs. 3.10 to 3.12 agree on 1505 and 1375, so those are used.)
2. Random designs on random curves with bends and boiling stretches, with and without a split (a fixed seed); some of them cross.
3. Two real n-butane streams, one condensing and one boiling, with CoolProp (MIT) and its Peng-Robinson, as in reference_heat_targets.py.

Writes validation/fixtures/heat-network.json.

Usage: python validation/python/reference_heat_network.py      (needs numpy and CoolProp; last run with CoolProp 8.2.0)
"""
import json
import random
from importlib.metadata import version
from pathlib import Path

import numpy as np

from reference_heat_targets import above as heat_above, targets

OUT = Path(__file__).resolve().parents[1] / "fixtures" / "heat-network.json"
K, SLICES = 273.15, 20000


class Stream:
    """A table of temperature against the heat exchanged since the inlet; pieces [(T1, T2, q)]."""

    def __init__(self, kind, pieces):
        self.kind, self.pieces = kind, pieces
        # a step of temperature at one heat does not occur here, so the table is a function
        self.h = np.concatenate([[0], np.cumsum([q for *_, q in pieces])])
        self.T = np.array([pieces[0][0]] + [b for _, b, _ in pieces])
        self.total = float(self.h[-1])

    def at(self, h):
        return np.interp(h, self.h, self.T)


def run(streams, dT, design, U=500.0):
    """design: units (id, hot, cold, q, h_hot, f_hot, h_cold, f_cold): q kW, starting at the heat h on each stream, on a branch with the share f of the flow."""
    t = targets([(s.kind, s.pieces) for s in streams.values()], dT)
    pinch = t["pinch_shifted"]
    out, used = [], {k: 0.0 for k in streams}
    # A load held exactly at the pinch lies above it or below it: the pinch is where no heat flows, so where the shortage above equals the hot utility.
    # From the top down: first just above the loads at that temperature, else just below them.
    held_above = False
    if pinch is not None:
        shifted = {w: [(a + d, b + d, q) for s in streams.values() if s.kind == w for a, b, q in s.pieces] for w, d in (("hot", -dT / 2), ("cold", dT / 2))}
        held_above = abs(heat_above(shifted["cold"], pinch, False) - heat_above(shifted["hot"], pinch, False) - t["hot"]) > 1e-7 * sum(s.total for s in streams.values())

    def above(s, T, dq):
        if pinch is None:
            return 0.0
        d = (T - dT / 2 if s.kind == "hot" else T + dT / 2) - pinch
        return float(np.sum(dq[(d > 1e-9) | (held_above & (np.abs(d) <= 1e-9))]))

    for uid, hot, cold, q, hh, fh, hc, fc in design:
        H, C = streams[hot], streams[cold]
        # the slices, with the corners of both tables among their borders
        x = np.linspace(0, q, SLICES + 1)
        x = np.unique(np.concatenate([x, [v for v in (H.h - hh) * fh if 0 < v < q], [v for v in q - (C.h - hc) * fc if 0 < v < q]]))
        Th, Tc = H.at(hh + x / fh), C.at(hc + (q - x) / fc)
        d, mid, dq = Th - Tc, (x[1:] + x[:-1]) / 2, np.diff(x)
        dm = H.at(hh + mid / fh) - C.at(hc + (q - mid) / fc)
        r = {"id": uid, "duty_kW": q, "T": [float(Th[0]), float(Th[-1]), float(Tc[-1]), float(Tc[0])], "dT_min_K": float(d.min()), "cross": bool(d.min() <= 0)}
        if not r["cross"]:
            r["area_m2"] = float(np.sum(dq / dm)) * 1000 / U
            r["cross_pinch_kW"] = above(H, H.at(hh + mid / fh), dq) - above(C, C.at(hc + (q - mid) / fc), dq)
        out.append(r)
        used[hot] += q
        used[cold] += q
    left = {k: s.total - used[k] for k, s in streams.items()}
    return {"targets": t, "units": out, "heating_kW": sum(left[k] for k, s in streams.items() if s.kind == "cold"), "cooling_kW": sum(left[k] for k, s in streams.items() if s.kind == "hot")}


def random_cases(count=80):
    rnd, cases = random.Random(5), []
    while len(cases) < count:
        n, streams = rnd.randint(2, 5), {}
        for i in range(n):
            kind = "hot" if i == 0 else "cold" if i == 1 else rnd.choice(["hot", "cold"])
            T, pieces = (rnd.uniform(380, 480) if kind == "hot" else rnd.uniform(285, 330)), []
            for _ in range(rnd.randint(1, 4)):
                step = 0 if rnd.random() < 0.25 else rnd.uniform(5, 40)
                T2 = T - step if kind == "hot" else T + step
                pieces.append((T, T2, rnd.uniform(50, 500)))
                T = T2
            streams[f"{kind[0].upper()}{i}"] = Stream(kind, pieces)
        dT = rnd.choice([5, 10, 20])
        hots, colds = ([k for k, s in streams.items() if s.kind == w] for w in ("hot", "cold"))
        # sometimes one stream is split at some place; the units on it then go on its branches
        split = None
        if rnd.random() < 0.4:
            k = rnd.choice(list(streams))
            f = round(rnd.uniform(0.2, 0.8), 3)
            split = {"id": "S", "stream": k, "branches": [f, round(1 - f, 3)]}
        place = {k: 0.0 for k in streams}          # heat used so far on a stream without a split
        on = [0.0, 0.0]                            # and on each branch
        after, last = {k: None for k in streams}, [None, None]
        design, given = [], []
        for u in range(rnd.randint(1, 4)):
            # units are laid along the hot streams from the inlet, along the cold ones too: the order is then known without solving anything
            pick, entry, starts = {}, {"id": f"X{u + 1}"}, []
            room = 1e9
            for side, names in (("hot", hots), ("cold", colds)):
                k = pick[side] = rnd.choice(names)
                b = rnd.randrange(2) if split and split["stream"] == k else None
                f = split["branches"][b] if b is not None else 1.0
                h = on[b] / f if b is not None else place[k]
                room = min(room, (streams[k].total - h) * f)
                starts.append((k, b, f, h))
                entry[side] = k
                entry[f"{side}_after"] = (last[b] or f"S.{b + 1}") if b is not None else after[k]
            if room < 1:
                continue
            q = round(room * rnd.uniform(0.1, 0.7), 4)
            for k, b, f, h in starts:
                if b is None:
                    place[k] += q
                    after[k] = entry["id"]
                else:
                    on[b] += q
                    last[b] = entry["id"]
            (a, _, fa, ha), (c, _, fc, hc) = starts
            design.append((entry["id"], a, c, q, ha, fa, hc, fc))
            entry["duty_kW"] = q
            given.append(entry)
        r = run(streams, dT, design)
        crossing = sum(x["cross"] for x in r["units"])
        if crossing and sum(any(x["cross"] for x in c["expected"]["units"]) for c in cases) >= count // 5:
            continue
        cases.append({"dTmin_K": dT, "streams": [{"id": k, "kind": s.kind, "segments": [{"T_from_K": a, "T_to_K": b, "duty_kW": q} for a, b, q in s.pieces]} for k, s in streams.items()],
                      "network": {"exchangers": given, **({"splits": [split]} if split else {})}, "expected": r})
    return cases


def printed():
    def s(kind, CP, a, b, shift=0.0):
        return Stream(kind, [(a + K + shift, b + K + shift, CP * abs(b - a))])
    nptel = {"1": s("hot", 3, 200, 65), "2": s("hot", 6, 90, 30), "3": s("cold", 3.5, 30, 142), "4": s("cold", 4, 25, 130)}
    # below the pinch stream 2 is split 4 : 2 and stream 3 1.5 : 2
    n = run(nptel, 10, [("X1", "1", "3", 217, 113, 1, 175, 1), ("X2", "1", "4", 113, 0, 1, 220, 1), ("Y1", "1", "3", 75, 330, 1, 0, 1.5 / 3.5),
                        ("Y2", "2", "4", 220, 0, 4 / 6, 0, 1), ("Y3", "2", "3", 100, 0, 2 / 6, 0, 2 / 3.5)])
    mann = {"H1": s("hot", 20, 175, 45, 10), "H2": s("hot", 40, 125, 65, 10), "C1": s("cold", 30, 60, 195, -10), "C2": s("cold", 15, 80, 152, -10)}
    m = run(mann, 20, [("E1", "H1", "C2", 675, 1000, 1, 0, 1), ("E2", "H1", "C1", 1000, 0, 1, 1950, 1), ("E3", "H2", "C1", 1950, 0, 1, 0, 1)])
    return {"nptel": n, "mann": m}


def butane():
    """n-butane, 60 kmol/h at 1000 kPa from 400 to 330 K (it condenses), heats n-butane, 100 kmol/h at 500 kPa from 290 K on (it warms up and boils)."""
    import CoolProp.CoolProp as CP
    b, MW, streams = "PR::n-Butane", CP.PropsSI("M", "n-Butane") * 1000, {}
    for name, kind, F, P, T1, T2 in (("E2:hot", "hot", 60, 1000, 400, 330), ("E1:cold", "cold", 100, 500, 290, 340)):
        kW, Tb = F * MW / 3600 / 1000, CP.PropsSI("T", "P", P * 1000, "Q", 0, b)
        h = lambda T, side: CP.PropsSI("H", "P", P * 1000, "Q", side, b) if T == Tb else CP.PropsSI("H", "T", T, "P", P * 1000, b)
        lo, hi, parts = min(T1, T2), max(T1, T2), []
        for x, y, side in ((lo, Tb, 0), (Tb, hi, 1)):
            pts = np.linspace(x, y, 201)
            pts[0], pts[-1] = x, y
            H = [h(T, side) for T in pts]
            parts += [(pts[i], pts[i + 1], (H[i + 1] - H[i]) * kW) for i in range(200)]
            if side == 0:
                parts.append((Tb, Tb, (h(Tb, 1) - h(Tb, 0)) * kW))
        streams[name] = Stream(kind, parts if kind == "cold" else [(q, p, d) for p, q, d in reversed(parts)])
    r = run(streams, 10, [("X1", "E2:hot", "E1:cold", 380.0, 0, 1, 0, 1)])
    return {**r, "totals_kW": {k: s.total for k, s in streams.items()}, "CoolProp": version("CoolProp")}


if __name__ == "__main__":
    data = {"U_W_m2K": 500, "printed": printed(), "butane": butane(), "random": random_cases()}
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    print(json.dumps({"printed": data["printed"], "butane": data["butane"]}, indent=1))
    print(len(data["random"]), "random designs,", sum(any(x["cross"] for x in c["expected"]["units"]) for c in data["random"]), "with a cross,", sum("splits" in c["network"] for c in data["random"]), "with a split")
