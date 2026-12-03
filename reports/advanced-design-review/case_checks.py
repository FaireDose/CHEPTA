"""Public development checks, with explicit model versions and comparison bases."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from engines.design import kinetic_pfr
from engines.thermo import chepta_eos, thermopack_tp, two_liquid_candidate


def read(path):
    return json.loads(path.read_bytes())


def versions(path):
    return subprocess.check_output(
        ["git", "-C", str(path), "rev-parse", "HEAD"], text=True
    ).strip()


def reactor(lab):
    case = lab / "cases/ethanol-zsm5-573k"
    spec = read(case / "input.json")
    params = spec["constants"]
    ids = spec["components"]
    nu = [[rxn.get(i, 0) for rxn in spec["stoichiometry"]] for i in ids]
    feed = np.array([spec["feed_mol_h"] / 3600, 0.0, 0.0, 0.0])
    density = spec["bed_kg_m3"]
    answers = []
    for run in read(case / "results-chepta-0.6.2/run-manifest.json")["runs"]:
        full = run["variant"] == "table12_adsorption"

        def rates(_, flows, full=full):
            a, o, w, e = flows / sum(flows) * spec["P_kPa"] / 101.325
            d1, d2 = 1 + params["KA1"] * a, 1 + params["KA2"] * a
            if full:
                d1 += params["KE1"] * e + params["KW1"] * w
                d2 += params["KE2"] * e + params["KW2"] * w + params["KO2"] * o
            r1 = params["k1"] * (a - o * w / params["Keq1"]) / d1
            r2 = (
                params["k2"]
                * params["KA2"] ** 2
                * (a * a - w * e / params["Keq2"])
                / d2**2
            )
            # mol/(g catalyst h) × g catalyst/m3 ÷ s/h
            return np.array([r1, r2]) * density * 1000 / 3600

        pred = kinetic_pfr(
            nu, rates, feed, run["W_kg"] / density, atol=1e-16, rtol=1e-10
        )
        path = case / run["output_file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != run["output_file_sha256"]:
            raise ValueError(f"Archive hash mismatch: {path.name}")
        out = read(path)["value"]["streams"]["product"]["flow_kmol_h"]
        expected = np.array([out[c] / 3.6 for c in ids])
        rel = max(abs(np.asarray(pred["outlet_mol_s"]) - expected) / expected)
        if rel >= 1e-5:
            raise ValueError(f"{run['id']} archived CHEPTA outlet error {rel}")
        answers.append(dict(case=run["id"], max_relative_component_error=float(rel)))
    return answers


def phase(core):
    cases = read(core / "validation/data/eos/mhv1_m8_check.json")["points"]
    point = cases[0]
    with chepta_eos(
        core, dict(components=point["ids"], model="PR", mixing="MHV1")
    ) as eos:
        out = two_liquid_candidate(eos, point["z"], point["T_K"], point["P_kPa"])
    maxerr = max(
        abs(a - b)
        for actual, ref in zip(out["phases"], point["liquids"])
        for a, b in zip(
            [actual["fraction"], *actual["x"]], [ref["fraction"], *ref["composition"]]
        )
    )
    if maxerr > 1e-5:
        raise ValueError(f"Mismatch against M8 independent implementation: {maxerr}")
    return dict(independent_max_abs_error=maxerr, **out)


def associations(core):
    source = read(
        core / "validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json"
    )
    rows = []
    for T, P, w, c in source["rows"]:
        for model in ["SRK-CPA", "PC-SAFT", "CHEPTA PR+MHV1"]:
            if model == "CHEPTA PR+MHV1":
                with chepta_eos(
                    core,
                    dict(components=source["components"], model="PR", mixing="MHV1"),
                ) as eos:
                    phases = two_liquid_candidate(
                        eos, [0.99, 0.01], T + 273.15, P * 100
                    )["phases"]
                    xs = [p["x"] for p in phases]
            else:
                try:
                    result = thermopack_tp(
                        model, ["CO2", "H2O"], [0.99, 0.01], T + 273.15, P * 100
                    )
                except (ValueError, subprocess.TimeoutExpired) as exc:
                    rows.append(
                        dict(P_bar=P, model=model, status="refused", reason=str(exc))
                    )
                    continue
                xs = [p["composition"] for p in result["branches"]]
            rich, aqueous = sorted(xs, key=lambda x: -x[0])
            rows.append(
                dict(
                    P_bar=P,
                    model=model,
                    status="calculated",
                    water_in_CO2=rich[1],
                    measured_water_in_CO2=w / 1000,
                    relative_error_water=rich[1] / (w / 1000) - 1,
                    CO2_in_water=aqueous[0],
                    measured_CO2_in_water=c / 100 if c is not None else None,
                    relative_error_CO2=aqueous[0] / (c / 100) - 1
                    if c is not None
                    else None,
                )
            )
    return rows


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--core", required=True, type=Path)
    p.add_argument("--lab", required=True, type=Path)
    p.add_argument(
        "--association",
        action="store_true",
        help="Include optional ThermoPack comparison.",
    )
    a = p.parse_args()
    evidence = dict(
        core_commit=versions(a.core),
        lab_commit=versions(a.lab),
        M8=phase(a.core),
        reactor_archive_062=reactor(a.lab),
    )
    if a.association:
        evidence["binary_model_comparison"] = associations(a.core)
    print(json.dumps(evidence, indent=2, allow_nan=False))
