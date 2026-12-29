"""
Independent reference for the heat targets (src/flowsheet/heat-targets.js; proposal 0031, steps A1 and A2), written from the sources, not from the
JavaScript. It shares no code and no property data with the engine.

1. The targets by another road than the cascade: at any shifted temperature T the heat needed above T minus the heat given above T must come from
   outside, so the hot utility is the largest such shortage and the pinch is where it occurs; the cold utility follows from the energy balance.
   (The cascade of Westphalen and Wolf Maciel finds the same number by adding interval by interval.)
2. The two open worked examples:
   - Westphalen and Wolf Maciel, Braz. J. Chem. Eng. 16(3) (1999), doi:10.1590/S0104-66321999000300006, Table 1 (after Linnhoff et al. 1982), read
     2026-12-29: 20 000 and 60 000 kJ/h, pinch 85 degC, at a smallest difference of 10 K;
   - Northwestern University Process Design wiki, "Pinch analysis": 2900 and 600 kW, shifted pinch 90 degC, at 20 K. The stream data are those written
     down in proposals/0031-heat-integration.md on 2026-12-03; the site did not answer on 2026-12-29.
3. Westphalen and Wolf Maciel's Table 2: the same four streams as real hydrocarbon mixtures. Their temperature-heat curves come from the open library
   thermo (Caleb Bell, MIT): Peng-Robinson with its own constants, ideal-gas heat capacities and ChemSep's k_ij, each curve cut at 400 equal steps of
   temperature. The article's own result (5883 and 45 882 kJ/h, from HYSIM's Peng-Robinson) stands beside it.
4. Random streams with constant heat capacities and with loads at one temperature (a fixed seed).
5. A pure substance: n-butane heated and boiled at 500 kPa against water cooled, with CoolProp (MIT), by its own
   Peng-Robinson backend, as in reference_heat_exchange.py.

Writes validation/fixtures/heat-targets.json.

Usage: python validation/python/reference_heat_targets.py      (needs thermo and CoolProp; last run with thermo 0.6.1 and CoolProp 8.2.0)
"""
import json
import random
from importlib.metadata import version
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "fixtures" / "heat-targets.json"


def above(pieces, T, closed):
    """The heat of the pieces (T1, T2, q) above T; a load at exactly T counts when `closed`."""
    s = 0.0
    for a, b, q in pieces:
        lo, hi = min(a, b), max(a, b)
        if hi == lo:
            s += q if (lo > T or (closed and lo == T)) else 0.0
        elif hi > T:
            s += q * (hi - max(lo, T)) / (hi - lo)
    return s


def targets(streams, dT):
    """streams: [(kind, [(T1, T2, q), ...])]. Returns the hot utility, the cold utility and the shifted pinch (None: no pinch)."""
    hot = [(a - dT / 2, b - dT / 2, q) for k, p in streams if k == "hot" for a, b, q in p]
    cold = [(a + dT / 2, b + dT / 2, q) for k, p in streams if k == "cold" for a, b, q in p]
    total = sum(q for *_, q in hot) + sum(q for *_, q in cold)
    # the shortage just above T (loads at T itself not yet counted) and with the loads at T counted
    short = [(above(cold, T, c) - above(hot, T, c), T) for T in {x for a, b, _ in hot + cold for x in (a, b)} for c in (False, True)]
    QH = max(0.0, max(s for s, _ in short))
    QC = QH + sum(q for *_, q in hot) - sum(q for *_, q in cold)
    eps = 1e-9 * total
    QH, QC = (0.0 if abs(v) < eps else v for v in (QH, QC))
    at = max((T for s, T in short if abs(s - QH) <= eps), default=None) if QH > 0 and QC > 0 else None
    return {"hot": QH, "cold": QC, "pinch_shifted": at}


K = 273.15


def straight(kind, CP, Ts, Tt):
    return (kind, [(Ts + K, Tt + K, CP * abs(Tt - Ts))])


NORTHWESTERN = [straight("hot", 40, 180, 40), straight("hot", 30, 150, 60), straight("cold", 60, 30, 180), straight("cold", 20, 80, 160)]
LINNHOFF = [straight("cold", 2000, 20, 135), straight("hot", 3000, 170, 60), straight("cold", 4000, 80, 140), straight("hot", 1500, 150, 30)]

# Westphalen and Wolf Maciel, Table 2: kind, supply and target in degC, kPa, kgmol/h, mole fractions H2, C1, C2, C3, iC4, nC4, printed duty in kJ/h
TABLE2 = [
    ("cold", 20, 135, 1200, 12.8067, [0.1, 0.1, 0.2, 0.2, 0.2, 0.2], 230000),
    ("hot", 170, 60, 800, 33.8155, [0.1, 0.1, 0.2, 0.2, 0.2, 0.2], 330000),
    ("cold", 80, 140, 800, 38.4856, [0.0, 0.1, 0.1, 0.2, 0.3, 0.3], 240000),
    ("hot", 150, 30, 1200, 8.3246, [0.0, 0.1, 0.2, 0.2, 0.3, 0.2], 180000),
]


def table2():
    from thermo import CEOSGas, CEOSLiquid, ChemicalConstantsPackage, FlashVL, PRMIX
    from thermo.interaction_parameters import IPDB
    c, p = ChemicalConstantsPackage.from_IDs(["hydrogen", "methane", "ethane", "propane", "isobutane", "butane"])
    kijs = IPDB.get_ip_asymmetric_matrix("ChemSep PR", c.CASs, "kij")
    eos = {"Pcs": c.Pcs, "Tcs": c.Tcs, "omegas": c.omegas, "kijs": kijs}
    flash = FlashVL(c, p, liquid=CEOSLiquid(PRMIX, eos_kwargs=eos, HeatCapacityGases=p.HeatCapacityGases),
                    gas=CEOSGas(PRMIX, eos_kwargs=eos, HeatCapacityGases=p.HeatCapacityGases))
    streams, rows, n = [], [], 400
    for kind, Ts, Tt, P, F, z, printed in TABLE2:
        pts = [Ts + K + (Tt - Ts) * i / n for i in range(n + 1)]
        res = [flash.flash(T=T, P=P * 1000, zs=z) for T in pts]
        H = [F * r.H() for r in res]  # kmol/h x J/mol = kJ/h
        streams.append((kind, [(pts[i], pts[i + 1], abs(H[i + 1] - H[i])) for i in range(n)]))
        rows.append({"kind": kind, "Ts_C": Ts, "Tt_C": Tt, "P_kPa": P, "F_kmol_h": F, "z": z, "printed_kJ_h": printed, "duty_kJ_h": abs(H[-1] - H[0]), "VF_in": res[0].VF, "VF_out": res[-1].VF})
    return {"streams": rows, "dTmin_K": 10, "reference_kJ_h": targets(streams, 10), "printed_kJ_h": {"hot": 5883, "cold": 45882},
            "k_ij": "thermo, ChemSep PR", "thermo": version("thermo")}


def random_cases():
    rnd, out = random.Random(31), []
    for n in range(60):
        streams = []
        for _ in range(rnd.randint(1, 7)):
            kind, a, b = rnd.choice(["hot", "cold"]), rnd.uniform(280, 480), rnd.uniform(1, 120)
            q = round(rnd.uniform(10, 1000), 3)
            T2 = a if rnd.random() < 0.3 else a - b if kind == "hot" else a + b
            streams.append((kind, [(a, T2, q)]))
        # now and then a hot and a cold load that just meet the smallest difference
        dT = rnd.choice([0, 5, 10, 20])
        if n % 6 == 0:
            streams += [("hot", [(350.0 + dT / 2, 350.0 + dT / 2, 100.0)]), ("cold", [(350.0 - dT / 2, 350.0 - dT / 2, 150.0)])]
        out.append({"dTmin_K": dT, "streams": [{"kind": k, "T_supply_K": p[0][0], "T_target_K": p[0][1], "duty_kW": p[0][2]} for k, p in streams], "targets": targets(streams, dT)})
    return out


def butane():
    """n-butane, 100 kmol/h at 500 kPa, 290 to 340 K (it boils on the way), against n-butane, 60 kmol/h at 1000 kPa, 400 to 330 K (it condenses)."""
    import CoolProp.CoolProp as CP
    b, MW = "PR::n-Butane", CP.PropsSI("M", "n-Butane") * 1000
    streams = []
    for kind, F, P, T1, T2 in (("cold", 100, 500, 290, 340), ("hot", 60, 1000, 400, 330)):
        kW = F * MW / 3600 / 1000
        Tb = CP.PropsSI("T", "P", P * 1000, "Q", 0, b)

        def h(T, side):
            return CP.PropsSI("H", "P", P * 1000, "Q", side, b) if T == Tb else CP.PropsSI("H", "T", T, "P", P * 1000, b)

        lo, hi, pieces = min(T1, T2), max(T1, T2), []
        for x, y, side in ((lo, Tb, 0), (Tb, hi, 1)):
            pts = [x + (y - x) * i / 200 for i in range(201)]
            pts[0], pts[-1] = x, y
            H = [h(T, side) for T in pts]
            pieces += [(pts[i], pts[i + 1], (H[i + 1] - H[i]) * kW) for i in range(200)]
        pieces.append((Tb, Tb, (h(Tb, 1) - h(Tb, 0)) * kW))
        streams.append((kind, pieces))
    return {"dTmin_K": 10, "targets": targets(streams, 10), "duties_kW": [sum(q for *_, q in p) for _, p in streams], "CoolProp": version("CoolProp")}


if __name__ == "__main__":
    data = {"northwestern": {"dTmin_K": 20, **targets(NORTHWESTERN, 20)}, "linnhoff": {"dTmin_K": 10, **targets(LINNHOFF, 10)},
            "table2": table2(), "random": random_cases(), "butane": butane()}
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    print({k: data[k] for k in ("northwestern", "linnhoff", "butane")}, data["table2"], sep="\n")
