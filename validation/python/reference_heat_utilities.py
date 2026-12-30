"""
Independent reference for several hot and cold utilities (src/flowsheet/heat-levels.js; proposal 0031, step A4), written from the definitions, not from the
JavaScript. It shares no code with the engine.

Another way of calculating: one linear program for the whole plant, solved by HiGHS (scipy). The unknowns are the heat of every utility, hot and cold, and the
heat passed down from each temperature to the next. Each stretch between two neighbouring temperatures has its balance, and no heat may flow upwards. The engine
solves each side for itself, on the grand composite curve. What cannot be served comes from a very hot and goes to a very cold helper at a very high price. The
heating and cooling together are held at the least of the plant, found by the same program with the two helpers alone.

1. Printed examples (all read 2026-12-30, free to read):
   - NPTEL, IIT Roorkee, Process Integration, module 5, lecture 31, "Design for multiple pinch problem", Table 5.8, Figs. 5.38 and 5.42,
     https://archive.nptel.ac.in/content/storage2/courses/103107094/module5/lecture6/lecture6.pdf: 4.75 kW of steam at 252 °C, 5.25 kW at 192.85 °C;
   - its Tutorial 07, https://archive.nptel.ac.in/content/storage2/courses/103107094/module5/lecture6/Multiple%20utilities.pdf: 540 kW; 590 and 1850 kW of cooling;
   - D. Declercq, PinchCo case 27, Tables 27.1 to 27.3, https://pinchco.com/images/site/case27-pinchanalysisincaseofmultipleutilities.pdf: three steam levels with
     prices. Table 27.3 at 15, 20 and 25 K: 175, 212.5, 250 kW; 75 kW; 62.5 kW of high, middle and low pressure steam;
   - F. Özgülşen, The pinch design method for the synthesis of optimal heat exchanger networks, MSc thesis, Boğaziçi University (1988), Fig. 2.30 and page 99,
     https://digitalarchive.library.bogazici.edu.tr/bitstreams/3c9203a0-8d66-4b55-bcf1-6806eb59b5cf/download: at most 460 kW of steam raised at 110 °C out of
     2000 kW of cooling.
2. Random plants with loads at one temperature, and random utilities, some at one temperature and some over a range, at random prices (a fixed seed).

Writes validation/fixtures/heat-utilities.json.

Usage: python validation/python/reference_heat_utilities.py      (needs numpy and scipy)
"""
import json
import random
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

OUT = Path(__file__).resolve().parents[1] / "fixtures" / "heat-utilities.json"
K, HELP = 273.15, 1e4


def solve(streams, dT, levels):
    """streams: (kind, T1, T2, kW); levels: (id, side, T in, T out, price); -> the kW of each level and what the two helpers do."""
    def fixed(total):
        units = [("+", "hot", 5000.0, 5000.0, HELP)] + [("-", "cold", 1.0, 1.0, HELP)] + (list(levels) if total else [])
        load = [(k, a, b, q, None) for k, a, b, q in streams] + [(s, a, b, 1.0, i) for i, (_, s, a, b, _) in enumerate(units)]
        shift = {"hot": -dT / 2, "cold": dT / 2}
        load = [(k, min(a, b) + shift[k], max(a, b) + shift[k], q, i) for k, a, b, q, i in load]
        Ts = sorted({round(t, 9) for _, a, b, _, _ in load for t in (a, b)}, reverse=True)
        # the steps from the top down: between two temperatures; at one temperature first what gives heat, then what takes it
        steps = []
        for n, T in enumerate(Ts):
            if n:
                steps.append([(k, q * max(0.0, min(b, Ts[n - 1]) - max(a, T)) / (b - a), i) for k, a, b, q, i in load if b - a > 1e-9])
            for kind in ("hot", "cold"):
                steps.append([(k, q, i) for k, a, b, q, i in load if b - a <= 1e-9 and k == kind and abs(a - T) < 1e-8])
        n, m = len(units), len(steps)
        A, rhs = np.zeros((m, n + m)), np.zeros(m)
        for r, step in enumerate(steps):
            A[r, n + r] = 1                       # the heat passed on
            if r:
                A[r, n + r - 1] = -1              # the heat that arrived
            for k, q, i in step:
                sign = 1 if k == "hot" else -1
                if i is None:
                    rhs[r] += sign * q
                else:
                    A[r, i] -= sign * q
        bounds = [(0, None)] * (n + m - 1) + [(0, 0)]
        cost = np.zeros(n + m)
        cost[:n] = [u[4] for u in units]
        if total:
            hot = np.zeros(n + m)
            hot[:n] = [u[1] == "hot" for u in units]
            A, rhs = np.vstack([A, hot]), np.append(rhs, total["hot"])
        r = linprog(cost, A_eq=A, b_eq=rhs, bounds=bounds, method="highs", options={"primal_feasibility_tolerance": 1e-9, "dual_feasibility_tolerance": 1e-9})
        assert r.status == 0, r.message
        return {u[0]: float(x) for u, x in zip(units, r.x)}
    least = fixed(None)
    q = fixed({"hot": least["+"]})
    return {"hot_kW": least["+"], "cold_kW": least["-"], "not_served": {"hot_kW": q.pop("+"), "cold_kW": q.pop("-")}, "kW": q,
            "cost": sum(q[i] * p for i, _, _, _, p in levels)}


def printed():
    def s(kind, a, b, cp):
        return (kind, a + K, b + K, cp * abs(a - b))

    def u(name, a, b, p, side="hot"):
        return (name, side, a + K, b + K, p)
    nptel = [s("hot", 270, 35, 0.1), s("hot", 220, 60, 0.22), s("cold", 40, 190, 0.18), s("cold", 150, 240, 0.3)]
    tutorial = [s("hot", 190, 50, 18), s("hot", 160, 50, 42), s("cold", 70, 190, 27), s("cold", 40, 140, 20)]
    shenoy = [s("hot", 105, 25, 10), s("hot", 185, 35, 5), s("cold", 25, 185, 7.5)]
    thesis = [s("hot", 180, 40, 20), s("hot", 150, 40, 40), s("cold", 60, 180, 30), s("cold", 30, 130, 22)]
    steam = [u("HP", 210, 209, 160), u("MP", 160, 159, 110), u("LP", 130, 129, 50)]
    return {"nptel": solve(nptel, 10, [u("HP", 252, 252, 2), u("LP", 192.85, 192.85, 1), u("CW", 25, 35, 1, "cold")]),
            "tutorial": solve(tutorial, 10, [u("HU", 210, 209, 1), u("CU1", 120, 121, 1, "cold"), u("CU2", 35, 50, 2, "cold")]),
            "shenoy": {str(d): solve(shenoy, d, steam) for d in (15, 20, 25)},
            "thesis": solve(thesis, 10, [u("HU", 210, 210, 1), u("VLP", 110, 110, -1, "cold"), u("CW", 20, 25, 1, "cold")])}


def random_cases(count=80, seed=20261230):
    rnd, cases = random.Random(seed), []
    while len(cases) < count:
        streams = []
        for kind in ("hot", "cold"):
            for _ in range(rnd.randint(1, 4)):
                a, b = sorted((round(rnd.uniform(300, 520), 1), round(rnd.uniform(300, 520), 1)))
                if rnd.random() < 0.3:
                    b = a
                streams.append((kind, *((b, a) if kind == "hot" else (a, b)), round(rnd.uniform(50, 2000), 1)))
        levels = []
        for side in ("hot", "cold"):
            for j in range(rnd.randint(1, 4)):
                a = round(rnd.uniform(380, 580) if side == "hot" else rnd.uniform(275, 430), 1)
                wide = rnd.random() < 0.4
                b = round(a + rnd.uniform(5, 60) * (-1 if side == "hot" else 1), 1) if wide else a
                levels.append((f"{side[0].upper()}{j + 1}", side, a, b, round(rnd.uniform(1, 20), 3)))
        dT = rnd.choice([0, 5, 10, 20])
        r = solve(streams, dT, levels)
        if (min(r["hot_kW"], r["cold_kW"]) < 1 or max(r["not_served"].values()) > 1) and rnd.random() < 0.7:
            continue
        cases.append({"dTmin_K": dT, "streams": streams, "levels": levels, "expected": r})
    return cases


if __name__ == "__main__":
    data = {"printed": printed(), "random": random_cases()}
    OUT.write_text(json.dumps(data) + "\n")
    print(json.dumps(data["printed"], indent=1))
    c = data["random"]
    print(len(c), "random plants;", sum(sum(v > 1e-6 for v in x["expected"]["kW"].values()) > 2 for x in c), "use more than two utilities;", sum(max(x["expected"]["not_served"].values()) > 1e-6 for x in c), "cannot be served in full")
