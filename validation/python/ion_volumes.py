"""The volume that each ion takes in water, for the density of salt solutions (proposal 0035, step E7).

    python validation/python/ion_volumes.py --phreeqc DIR --write     # DIR: the unpacked PHREEQC 3.8.6; writes src/data/ion-volumes.json
    python validation/python/ion_volumes.py                           # calculates densities a second way and compares them with measured ones

Numbers: "-Vm" of database/pitzer.dat, and of database/phreeqc.dat for the species that pitzer.dat does not have (NH4+, NO3-, phosphate ...),
U.S. Geological Survey, unchanged. Equation (the end of both files; src/prep.cpp, calc_vm; src/utilities.cpp, calc_dielectrics):

    V = 41.84 (0.1 a1 + 100 a2/(2600 + p) + a3/(T - 228) + 1e4 a4/((2600 + p)(T - 228)) - 1e5 W Q) + z^2/2 Av f(I) + (i1 + i2/(T - 228) + i3 (T - 228)) I^i4     cm3/mol
    f = sqrt(I)/(1 + a0 B sqrt(I)),  Q = d(eps)/dp / eps^2,  Av: the Debye-Hueckel slope for volumes;  p in bar, T in K, I in mol/kg

Density = (1000 + sum m M)/(1000/rho_water + sum m V). Water: CoolProp here, IAPWS-IF97 in the engine. H+ has the volume zero (the convention of the file).
"""
import argparse, json, math, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "src/data/ion-volumes.json"
MEASURED = ROOT / "validation/data/electrolytes/densities_measured.json"


def read(path):
    """{ species: numbers after -Vm } of the block SOLUTION_SPECIES."""
    out, now, block = {}, None, None
    for line in path.read_text(errors="replace").splitlines():
        text = line.split("#")[0].rstrip()
        if re.fullmatch(r"[A-Z_]{4,}", text.strip()):
            block = text.strip()
        if block != "SOLUTION_SPECIES":
            continue
        if "=" in text:
            now = text.split("=")[1].split()[0]
        m = re.match(r"\s*-Vm\s+(.*)", text, re.I)
        if m and now:
            out[now] = [float(x) for x in m.group(1).split()]
    return out


def write(folder):
    first, second = (read(next(pathlib.Path(folder).rglob(f"database/{n}"))) for n in ("pitzer.dat", "phreeqc.dat"))
    ions = json.loads((ROOT / "src/data/ions.json").read_text())["species"]
    vol = {"H+": {"Vm": [0], "file": "convention"}}
    for s in ions:
        if s in vol:
            continue
        for d, name in ((first, "pitzer.dat"), (second, "phreeqc.dat")):
            if s in d:
                vol[s] = {"Vm": d[s], "file": name}
                break
    head = {"_about": "Volume of dissolved species, the numbers after -Vm (a1 a2 a3 a4 W a0 i1 i2 i3 i4) of pitzer.dat and phreeqc.dat of PHREEQC 3.8.6, unchanged; equation: src/thermo/electrolyte/volume.js. Made by validation/python/ion_volumes.py.",
            "notice": "From files of the U.S. Geological Survey (User Rights Notice in src/data/LICENSES.md). CHANGED by CHEPTA: only the species of src/data/ions.json are kept, as JSON.",
            "source_ids": ["usgs-phreeqc-pitzer"]}
    OUT.write_text(json.dumps(head, ensure_ascii=False)[:-1] + ', "species": {\n' + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in vol.items()) + "\n}}\n")
    print("written:", ", ".join(vol))


def water(T, P=101325.0):
    from CoolProp.CoolProp import PropsSI
    P = max(P, PropsSI("P", "T", T, "Q", 0, "Water") * 1.0001)
    return PropsSI("D", "T", T, "P", P, "Water"), PropsSI("ISOTHERMAL_COMPRESSIBILITY", "T", T, "P", P, "Water") * 1e5, P / 1e5   # kg/m3, 1/bar, bar


def volume(num, z, T, I):
    a1, a2, a3, a4, W, a0, i1, i2, i3, i4 = (num + [0] * 10)[:10]
    rho, kappa, p = water(T)
    c = -2.0525 + 3115.9 / (T - 182.89)
    b = -8032.5 + 4214200 / T + 2.1417 * T
    eps = 342.79 * math.exp(T * (-5.0866e-3 + 9.469e-7 * T)) + c * math.log((b + p) / (b + 1000))
    l = 1.671008e-3 / (eps * T)
    B = math.sqrt(8 * math.pi * 6.02214076e23 * l * rho / 1e6)   # 1/cm
    Av = B * l * 83.14462618 * T * (c / (b + p) / eps - kappa / 3)
    Q = c / (b + p) / eps ** 2
    v = 41.84 * (a1 * 0.1 + a2 * 100 / (2600 + p) + a3 / (T - 228) + a4 * 1e4 / (2600 + p) / (T - 228) - 1e5 * W * Q)
    s = math.sqrt(I)
    return v + (z * z / 2 * Av * s / (1 + a0 * B * 1e-8 * s) + (i1 + i2 / (T - 228) + i3 * (T - 228)) * I ** (i4 or 1) if z else 0)


SALTS = {"NaCl": {"Na+": 1, "Cl-": 1}, "KCl": {"K+": 1, "Cl-": 1}, "NaOH": {"Na+": 1, "OH-": 1}, "HCl": {"H+": 1, "Cl-": 1}, "HNO3": {"H+": 1, "NO3-": 1}, "Na2SO4": {"Na+": 2, "SO4-2": 1},
         "Na2CO3": {"Na+": 2, "CO3-2": 1}, "CaCl2": {"Ca+2": 1, "Cl-": 2}, "(NH4)2SO4": {"NH4+": 2, "SO4-2": 1}}


def density(vol, ions, molar, w, T):
    M = sum(k * molar[s][0] for s, k in ions.items())
    m = 1000 * w / (100 - w) / M
    I = sum(k * m * molar[s][1] ** 2 / 2 for s, k in ions.items())
    V = sum(k * m * volume(vol[s]["Vm"], molar[s][1], T, I) for s, k in ions.items())
    return (1000 + m * M) / (1e6 / water(T)[0] + V)


def compare():
    vol = json.loads(OUT.read_text())["species"]
    molar = {k: (v["MW"], v["charge"]) for k, v in json.loads((ROOT / "src/data/ions.json").read_text())["species"].items()}
    for salt, rows in json.loads(MEASURED.read_text())["salts"].items():
        if salt not in SALTS:
            continue
        off = [(100 * (density(vol, SALTS[salt], molar, w, t + 273.15) / d - 1), w, t) for w, t, d in rows]
        worst = max(off, key=lambda x: abs(x[0]))
        print(f"{salt:10s} {len(rows)} points, average {sum(abs(x[0]) for x in off) / len(off):.2f} %, largest {worst[0]:+.2f} % ({worst[1]} %, {worst[2]} C)")
    print(json.dumps({f"{s} {w} {t}": round(density(vol, SALTS[s], molar, w, t + 273.15), 6) for s, w, t in [("NaCl", 10, 20), ("NaOH", 20, 60), ("CaCl2", 20, 20), ("Na2SO4", 10, 100)]}))


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--phreeqc"); a.add_argument("--write", action="store_true")
    o = a.parse_args()
    if o.write:
        write(o.phreeqc)
    compare()
