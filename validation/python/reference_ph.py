"""Ions at equilibrium and the pH, solved a second time and in another way than src/equilibrium/speciation.js: the independent
reference of proposal 0035, step E3.

    python validation/python/reference_ph.py                    # compare with PHREEQC (stored) and with measured buffers
    python validation/python/reference_ph.py --write            # and write validation/fixtures/ions_ph.json
    python validation/python/reference_ph.py --phreeqc EXE DAT  # and run PHREEQC 3.8.6 (U.S. Geological Survey) again with pitzer.dat

Method: the fractions of each weak acid or base as the textbook formula in the activity of H+, the pH from electrical neutrality
with Brent's method, the water left from the balance of oxygen, and the activity coefficients (reference_pitzer.py) put back in
again and again until nothing changes. The JavaScript solves everything at once with Newton's method and never uses the
neutrality or an element by name. Units: mol/kg water, K.
"""
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
from electrolyte_data import with_survey   # noqa: E402
from reference_pitzer import MW, R, T0, Pitzer   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
IONS = json.loads((ROOT / "src/data/ions.json").read_text())
PITZER = json.loads((ROOT / "src/data/pitzer.json").read_text())
BUFFERS = ROOT / "validation/data/electrolytes/buffers_ph.json"
FIXTURE = ROOT / "validation/fixtures/ions_ph.json"
Z = {s: v["charge"] for s, v in IONS["species"].items()}
L10 = math.log(10)


def ln_k(rec, T):
    """ln K with the equation that belongs to the Pitzer numbers, where there is one"""
    eq = rec.get("log10K") or rec.get("with_pitzer", {}).get("log10K")
    if eq:
        a, b, c, d, e, f = list(eq) + [0] * (6 - len(eq))
        return L10 * (a + b * T + c / T + d * math.log10(T) + e / T**2 + f * T * T)
    return -rec["pK"] * L10 - rec["dH_J_mol"] / R * (1 / T - 1 / T0) + rec["dCp_J_molK"] / R * (T0 / T - 1 + math.log(T / T0))


def chains():
    """Every weak acid as [most acid form, ..., most basic form] with the reactions between them"""
    step = {}
    for r in IONS["reactions"]:
        if r["id"] == "water":
            continue
        acid = next(s for s, v in r["stoichiometry"].items() if v < 0 and s != "H2O")
        base = next(s for s, v in r["stoichiometry"].items() if v > 0 and s != "H+")
        step[acid] = (base, r)
    out = []
    for acid in step:
        if acid in (b for b, _ in step.values()):
            continue
        forms, recs = [acid], []
        while forms[-1] in step:
            b, r = step[forms[-1]]
            forms.append(b)
            recs.append(r)
        out.append((forms, recs))
    return out


CHAINS = chains()
oxygen = lambda s: sum(int(n or 1) for n in re.findall(r"O(?![a-z])(\d*)", re.sub(r"[+-]\d*$", "", s)))


def solve(model, feed, T):
    """feed: mol of species per kg of water put in -> molalities, water left (kg), pH, ln gamma, ln a_w"""
    total, spect = [], dict(feed)
    for forms, recs in CHAINS:
        t = sum(spect.pop(s, 0) for s in forms)
        if t > 0:
            total.append((forms, [ln_k(r, T) for r in recs], ["H2O" in r["stoichiometry"] for r in recs], t))
    spect.pop("H+", 0), spect.pop("OH-", 0)
    kw = ln_k(IONS["reactions"][0], T)
    o_all = 1 / MW + sum(v * oxygen(s) for s, v in feed.items())
    lg, law, w = {}, 0.0, 1.0
    g = lambda s: lg.get(s, 0.0)

    def state(ph):
        la = -ph * L10
        m = {s: v / w for s, v in spect.items()}
        for forms, ks, wet, t in total:
            f = [0.0]   # ln of the molality of each form relative to the most acid one
            for i, k in enumerate(ks):
                f.append(f[-1] + g(forms[i]) - g(forms[i + 1]) + k - la + (law if wet[i] else 0))
            top = max(f)
            e = [math.exp(x - top) for x in f]
            for s, x in zip(forms, e):
                m[s] = t / w * x / sum(e)
        m["H+"], m["OH-"] = math.exp(la - g("H+")), math.exp(kw + law - la - g("OH-"))
        return m

    old = None
    for _ in range(4000):
        ph = brentq(lambda p: sum(Z[s] * v for s, v in state(p).items()), -6, 20, xtol=1e-14, rtol=1e-14)
        m = state(ph)
        new, _, law_new = model.solve(m, T)
        w_new = MW * (o_all - w * sum(v * oxygen(s) for s, v in m.items()))
        change = max([abs(new[s] - g(s)) for s in new] + [abs(w_new - w), abs(ph - (old if old is not None else 99))])
        lg = {s: g(s) + 0.5 * (new[s] - g(s)) for s in new}
        law, w, old = law + 0.5 * (law_new - law), w + 0.5 * (w_new - w), ph
        if change < 1e-12:
            return m, w, ph, lg, law
    raise RuntimeError(f"no convergence: {feed}")


# ---- the cases, with the reactants as PHREEQC reads them -----------------------------------------------------------------
# weak acids that pitzer.dat does not have are given to PHREEQC as elements of their own, with the constants of ions.json
ELEMENT = {"NH4+": "Amm", "H3PO4": "Phos", "CH3COOH": "Acet", "SO2": "Sulfi", "C6H8O7": "Citr", "C4H4O4": "Male", "C4H6O4": "Succ", "C2H7NOH+": "Mea"}
CASES = [   # name, degC, [(component as in CHEPTA, reactant of PHREEQC, mol per kg of water)]
    ("pure water", 25, []),
    ("pure water at 60 degC", 60, []),
    ("sodium chloride", 25, [("NaCl", "NaCl", 1)]),
    ("hydrochloric acid, 1e-8", 25, [("HCl", "HCl", 1e-8)]),
    ("HCl with NaOH, exactly neutral", 25, [("HCl", "HCl", 1), ("NaOH", "NaOH", 1)]),
    ("HCl with NaOH, 1e-6 too much acid", 25, [("HCl", "HCl", 0.500001), ("NaOH", "NaOH", 0.5)]),
    ("acetic acid", 25, [("acetic acid", "HAcet", 0.1)]),
    ("acetic acid half neutralised", 25, [("acetic acid", "HAcet", 0.1), ("NaOH", "NaOH", 0.05)]),
    ("acetic acid at 5 degC", 5, [("acetic acid", "HAcet", 0.1), ("NaOH", "NaOH", 0.05)]),
    ("sodium carbonate", 25, [("Na2CO3", "Na2CO3", 0.5)]),
    ("carbon dioxide in water", 25, [("CO2", "CO2", 0.03)]),
    ("caustic, no CO2", 25, [("NaOH", "NaOH", 1)]),
    ("caustic with 0.5 CO2", 25, [("NaOH", "NaOH", 1), ("CO2", "CO2", 0.5)]),
    ("caustic with 0.9 CO2", 25, [("NaOH", "NaOH", 1), ("CO2", "CO2", 0.9)]),
    ("caustic with 1.0 CO2", 25, [("NaOH", "NaOH", 1), ("CO2", "CO2", 1.0)]),
    ("caustic with 0.5 CO2 at 60 degC", 60, [("NaOH", "NaOH", 1), ("CO2", "CO2", 0.5)]),
    ("strong caustic with CO2", 25, [("NaOH", "NaOH", 6), ("CO2", "CO2", 2)]),
    ("phosphoric acid", 25, [("phosphoric acid", "H3Phos", 0.1)]),
    ("phosphoric acid, second step", 25, [("phosphoric acid", "H3Phos", 0.05), ("NaOH", "NaOH", 0.075)]),
    ("phosphoric acid, third step", 25, [("phosphoric acid", "H3Phos", 0.03), ("KOH", "KOH", 0.08)]),
    ("phosphate at 50 degC", 50, [("phosphoric acid", "H3Phos", 0.05), ("NaOH", "NaOH", 0.075)]),
    ("sulfuric acid 0.01", 25, [("H2SO4", "H2SO4", 0.01)]),
    ("sulfuric acid 1", 25, [("H2SO4", "H2SO4", 1)]),
    ("sulfuric acid 4", 25, [("H2SO4", "H2SO4", 4)]),
    ("sulfuric acid and sodium sulfate", 25, [("H2SO4", "H2SO4", 0.5), ("Na2SO4", "Na2SO4", 1)]),
    ("ammonia", 25, [("ammonia", "Amm", 1)]),
    ("ammonia with HCl", 25, [("ammonia", "Amm", 1), ("HCl", "HCl", 0.5)]),
    ("ammonium chloride at 40 degC", 40, [("NH4Cl", "AmmHCl", 1)]),
    ("three acids with caustic", 25, [("citric acid", "H3Citr", 0.03), ("acetic acid", "HAcet", 0.05), ("phosphoric acid", "H3Phos", 0.02), ("NaOH", "NaOH", 0.09)]),
    ("three acids and ammonia, 45 degC", 45, [("maleic acid", "H2Male", 0.02), ("succinic acid", "H2Succ", 0.05), ("SO2", "H2Sulfi;H2O -1", 0.01), ("ammonia", "Amm", 0.06)]),
    ("carbonate, sulfate and MEA", 25, [("CO2", "CO2", 0.05), ("H2SO4", "H2SO4", 0.02), ("ethanolamine", "Mea", 0.09), ("NaOH", "NaOH", 0.05)]),
]
FEED = {"acetic acid": "CH3COOH", "phosphoric acid": "H3PO4", "ammonia": "NH3", "citric acid": "C6H8O7", "maleic acid": "C4H4O4", "succinic acid": "C4H6O4", "ethanolamine": "C2H7NO"}


def ions_of(name):
    s = next((x for x in IONS["salts"].values() if x["formula"] == name), None)
    if s:
        return s["ions"]
    name = FEED.get(name, name)
    if name in Z:
        return {name: 1}
    return {"NH4Cl": {"NH4+": 1, "Cl-": 1}, "KH2PO4": {"K+": 1, "H2PO4-": 1}, "NaH2PO4": {"Na+": 1, "H2PO4-": 1}, "Na2HPO4": {"Na+": 2, "HPO4-2": 1}, "KCl": {"K+": 1, "Cl-": 1}, "KNO3": {"K+": 1, "NO3-": 1}, "NaNO3": {"Na+": 1, "NO3-": 1}}[name]


def species_of(items):
    out = {}
    for name, v in items:
        for s, k in ions_of(name).items():
            out[s] = out.get(s, 0) + k * v
    return out


def text(s, z):
    return s + ("" if z == 0 else ("+" if z > 0 else "-") + (str(abs(z)) if abs(z) > 1 else ""))


def phreeqc(exe, dat):
    """All cases through PHREEQC. Its own pitzer.dat, plus the weak acids it does not have (constants of ions.json), water's own dissociation and the
    second step of sulfuric acid as in ions.json, and the pairs of NH4+ of pitzer.json."""
    names, master, spec = {}, [], []   # names: CHEPTA's species -> PHREEQC's
    for s in Z:
        names[s] = s
    for forms, recs in CHAINS:
        if forms[0] not in ELEMENT:
            continue
        x, n = ELEMENT[forms[0]], len(forms) - 1
        z0 = Z[forms[-1]]
        base = text(x, z0)
        for i, s in enumerate(forms):
            h = n - i
            names[s] = text((x if x in ("Amm", "Mea") else "") + (f"H{h}" if h > 1 else "H" if h else "") + (x if x not in ("Amm", "Mea") else ""), Z[s]) if h else base
        master.append(f" {x} {base} 0 1 1")
        spec.append(f" {base} = {base}\n  -log_k 0")
        add = [0.0] * 6
        for i in range(n - 1, -1, -1):
            r = recs[i]
            c, h = r["dCp_J_molK"] / R, r["dH_J_mol"] / R
            a = [(-r["pK"] * L10 + h / T0 - c * (1 + math.log(T0))) / L10, 0, (c * T0 - h) / L10, c, 0, 0]
            add = [p - q for p, q in zip(add, a)]
            spec.append(f" {base} + {n - i} H+ = {names[forms[i]]}\n  -analytic {' '.join(f'{v:.12g}' for v in add)}")
    w = next(r for r in IONS["reactions"] if r["id"] == "water")["log10K"]   # CHEPTA's own since step E5
    spec.append(f" H2O = OH- + H+\n  -analytic {' '.join(f'{v:.12g}' for v in w)}")
    r = next(r for r in IONS["reactions"] if r["id"] == "sulfate-2")
    c, h = r["dCp_J_molK"] / R, r["dH_J_mol"] / R
    a = [(-r["pK"] * L10 + h / T0 - c * (1 + math.log(T0))) / L10, 0, (c * T0 - h) / L10, c, 0, 0]
    spec.append(f" SO4-2 + H+ = HSO4-\n  -analytic {' '.join(f'{-v:.12g}' for v in a)}")
    nh4 = [p for p in PITZER["pairs"] if p["cation"] == "NH4+" and p["anion"] in ("Cl-", "SO4-2")]
    pit = [f" -{k}\n  {names['NH4+']} {p['anion']} {' '.join(map(str, p[j]))}" for j, k in (("beta0", "B0"), ("beta1", "B1"), ("Cphi", "C0")) for p in nh4]
    out = []
    for name, t, items in CASES:
        have = [s for s in Z if s in ("H+", "OH-") or any(s in f for f, _ in CHAINS) or s in ("Na+", "K+", "Cl-")]
        have = [s for s in have if s in ("H+", "OH-", "Na+", "K+", "Cl-", "SO4-2", "HSO4-", "CO2", "HCO3-", "CO3-2") or names[s] != s]
        inp = ["SOLUTION_MASTER_SPECIES", *master, "SOLUTION_SPECIES", *spec, "PITZER", " -macinnes false", *pit, "KNOBS", " -convergence_tolerance 1e-12", " -iterations 500",
               "SOLUTION 1", f" temp {t}", " pH 7 charge", "SELECTED_OUTPUT", " -file out.sel", " -reset false", " -high_precision true", "USER_PUNCH",
               " -headings pH aw w " + " ".join(f"m{i} g{i}" for i in range(len(have))), ' 10 PUNCH -LA("H+"), LA("H2O") * LOG(10), TOT("water")',
               *[f' {20 + i} PUNCH MOL("{names[s]}"), LG("{names[s]}") * LOG(10)' for i, s in enumerate(have)], "END",
               "USE solution 1", "REACTION_TEMPERATURE 1", f" {t}"]
        if items:
            inp += ["REACTION 1", *[f" {f.split()[0]} {v * float((f.split() + [1])[1]):.12g}" for _, fs, v in items for f in fs.split(";")], " 1"]
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "in").write_text("\n".join(inp + ["END"]) + "\n")
            done = subprocess.run([str(Path(exe).resolve()), "in", "out", str(Path(dat).resolve())], cwd=d, capture_output=True, text=True, timeout=60)
            if done.returncode:
                sys.exit(f"PHREEQC failed on {name}: {(Path(d) / 'out').read_text()[-1500:]}")
            v = [float(x) for x in (Path(d) / "out.sel").read_text().splitlines()[-1].split()]
        out.append({"name": name, "T_K": t + 273.15, "amount": {n: x for n, _, x in items},
                    "phreeqc": {"pH": v[0], "ln_a_w": v[1], "water_kg": v[2], "molality": {s: v[3 + 2 * i] for i, s in enumerate(have) if v[3 + 2 * i] > 1e-12}}})
    return out


def main():
    own, survey = Pitzer(PITZER, Z), Pitzer(with_survey(PITZER), Z)
    if "--phreeqc" in sys.argv:
        k = sys.argv.index("--phreeqc")
        cases = phreeqc(sys.argv[k + 1], sys.argv[k + 2])
    else:
        cases = json.loads(FIXTURE.read_text())["cases"]
    print(f"{'':42} PHREEQC   Python, same numbers       CHEPTA's numbers")
    for c in cases:
        feed = species_of(c["amount"].items())
        m, w, ph, lg, law = solve(survey, feed, c["T_K"])
        p = c["phreeqc"]
        worst = max((abs(math.log(m[s] / v)), s) for s, v in p["molality"].items() if s in m and m[s] > 0)
        m1, w1, ph1, lg1, law1 = solve(own, feed, c["T_K"])
        c["reference"] = {"pH": ph1, "ln_a_w": law1, "water_kg": w1, "molality": {s: v for s, v in m1.items() if v > 0}}
        print(f"{c['name']:42} {p['pH']:7.4f}   {ph:7.4f} {ph - p['pH']:+.4f}  largest d ln m {worst[0]:.1e} {worst[1]:8} d w {w - p['water_kg']:+.0e}   {ph1:7.4f}")
    doc = json.loads(BUFFERS.read_text())
    print("Measured buffers: pH(S), and p(aH gammaCl), which needs no convention for a single ion")
    for b in doc["buffers"]:
        for t, ph in b["pH"]:
            _, _, p, lg, _ = solve(own, species_of(b["amount"].items()), t + 273.15)
            print(f"  {b['name']:40} {t:3} degC  measured {ph:7.3f}  calculated {p:7.3f}  {p - ph:+.3f}")
        for t, v in b.get("p_aH_gammaCl", []):
            _, _, p, lg, _ = solve(own, {**species_of(b["amount"].items()), "Na+": species_of(b["amount"].items()).get("Na+", 0) + 1e-9, "Cl-": 1e-9}, t + 273.15)
            q = p - lg["Cl-"] / L10
            print(f"  {b['name']:40} {t:3} degC  p(aH gCl) {v:7.3f}  calculated {q:7.3f}  {q - v:+.3f}")
    if "--write" in sys.argv:
        FIXTURE.write_text(json.dumps({"about": "Ions at equilibrium for test/speciation.test.js, made by validation/python/reference_ph.py. amount: mol per kg of the water put in. phreeqc: PHREEQC 3.8.6 with its pitzer.dat, "
                                       "plus the weak acids of src/data/ions.json it does not have (their constants, no Pitzer numbers), the dissociation of water and the second step of sulfuric acid of ions.json and the NH4+ pairs of pitzer.json; compare with the Survey's numbers "
                                       "(`survey` in pitzer.json). reference: the second solution in Python with CHEPTA's own numbers.", "cases": cases}, indent=1) + "\n")


if __name__ == "__main__":
    main()
