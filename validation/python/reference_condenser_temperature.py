"""Independent reference for a stabiliser given its condenser temperature and a reflux ratio, whose distillate is hardly
more than the gases in its feed (decision docs/decisions/2026-12-22-06-condenser-temperature-search.md).

    python validation/python/reference_condenser_temperature.py [--write]     # validation/fixtures/condenser-temperature.json

It solves the MESH equations with reference_mesh.Column (scipy; no code shared with src/), with the start and the feed's
enthalpy of reference_column_more_gas.py. The engine is not run. SRK, partial condenser, 280 kPa, feed on stage 4 at
353.15 K; hydrogen, methane, benzene and toluene in the amounts of CHEPTA-Lab's request CR-2, the gases times `gas`.

  - cr2 and its neighbours: the condenser's temperature and the reflux ratio, reached in steps from an ordinary column
    (reflux ratio 5, distillate 1.35 times the gases);
  - end-*: the low end of the distillate flow at a reflux ratio of 0.2, where the reboiler's duty goes to nothing: the
    methane in the bottoms given and raised in steps, to the first column whose reboiler has below 0.2 % of the ordinary
    column's duty. Its top temperature is the lowest this reflux ratio can give.
"""
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference_column_more_gas as MG  # noqa: E402
import reference_mesh as RM  # noqa: E402

OUT = HERE.parents[1] / "validation" / "fixtures" / "condenser-temperature.json"
KMOL_H = MG.KMOL_H
IDS = ["hydrogen", "methane", "benzene", "toluene"]
FEED = [0.025864097998759338, 0.5718915584849814, 106.20613753305472, 34.92134444399103]     # kmol/h, CR-2


def case(id_, R, T=None, stages=10, gas=1.0):
    flows = [FEED[0] * gas, FEED[1] * gas, FEED[2], FEED[3]]
    return {"id": id_, "model": "SRK", "ids": IDS, "flows_kmol_h": flows, "feed": {"T_K": 353.15, "P_kPa": 280.0}, "stages": stages,
            "feed_stage": 4, "P_kPa": 280.0, "reflux_ratio": R, **({"condenser_T_K": T} if T else {})}


CASES = [case("cr2", 0.5, 311.15), case("low-reflux", 0.35, 311.15), case("cold-6-stages", 2.0, 290.0, stages=6),
         case("warm-15-stages-gas-x5", 1.0, 350.0, stages=15, gas=5.0), case("end-R0.2", 0.2)]


def walk(column, u, point, target, tries=400):
    """Newton solves from `point` to `target` (tuples), in steps halved where one fails."""
    a, b, t, dt, info = np.array(point), np.array(target), 0.0, 0.1, None
    for _ in range(tries):
        tn = min(1.0, t + dt)
        try:
            u, info = column(*(a + tn * (b - a))).solve(u)
            t, dt = tn, min(0.2, 1.5 * dt)
        except Exception:  # noqa: BLE001 (a failed step is halved; the caller is told when none is left)
            dt /= 2
            if dt < 1e-5:
                raise
        if t >= 1:
            return u, info
    raise RuntimeError("too many steps")


def run(c):
    t0 = time.time()
    f = np.array(c["flows_kmol_h"]) * KMOL_H
    F, z, gases = f.sum(), f / f.sum(), f[0] + f[1]
    th = RM.Eos(c["ids"], c["P_kPa"], c["model"])
    h = MG.tp_feed_h(RM.Eos(c["ids"], c["feed"]["P_kPa"], c["model"]), z, c["feed"]["T_K"])

    def column(specs):
        return RM.Column(th, len(c["ids"]), c["stages"], [(c["feed_stage"], F, z, h, 1.0)], "partial", specs)

    by_d = lambda lnR, D: column([{"kind": "reflux_ratio", "value": float(np.exp(lnR))}, {"kind": "distillate_flow_mol_s", "value": float(D)}])  # noqa: E731
    by_t = lambda lnR, T: column([{"kind": "reflux_ratio", "value": float(np.exp(lnR))}, {"kind": "condenser_T_K", "value": float(T)}])  # noqa: E731
    try:
        D, R, lnR = 1.35 * gases, 5.0, np.log(c["reflux_ratio"])
        k = by_d(np.log(R), D)
        u, info = k.solve(MG.start(k, D, R))
        if "condenser_T_K" in c:
            T = float(k.unpack(u)[1][0])
            u, info = walk(by_t, u, (np.log(R), T), (np.log(R), c["condenser_T_K"]))
            u, info = walk(by_t, u, (np.log(R), c["condenser_T_K"]), (lnR, c["condenser_T_K"]))
            k = by_t(lnR, c["condenser_T_K"])
        else:
            u, info = walk(by_d, u, (np.log(R), D), (lnR, D))
            ordinary = by_d(lnR, D).profile(u, info)["Q_reboiler_W"]
            # the bottoms' methane in place of the distillate carries the column down along the sharp front where the
            # gas begins to leave with the bottoms (the distillate hardly moves there, the methane 1e8-fold)
            by_m = lambda s: column([{"kind": "reflux_ratio", "value": c["reflux_ratio"]},  # noqa: E731
                                     {"kind": "bottoms_component_mol_s", "component": 1, "value": float(f[1] / (1 + np.exp(-s)))}])
            x, _, L = k.unpack(u)[:3]
            m = float(x[-1][1] * L[-1])
            s, step, duty = float(np.log(m / (f[1] - m))), 0.5, ordinary
            while duty > 0.002 * ordinary:
                if step < 1e-7:
                    raise RuntimeError(f"stopped at a reboiler duty of {duty / 1000:.3f} kW")
                try:
                    k = by_m(s + step)
                    v, i2 = k.solve(u)
                    q = k.profile(v, i2)["Q_reboiler_W"]
                except Exception:  # noqa: BLE001
                    q = -1.0
                if q <= 0:
                    step /= 2
                    continue
                u, info, s, duty, step = v, i2, s + step, q, min(1.0, 1.5 * step)
            k = by_m(s)
        p = k.profile(u, info)
    except Exception as e:  # noqa: BLE001 (reported, not hidden)
        print(f"{c['id']}: FAILED {e} ({time.time() - t0:.1f} s)", file=sys.stderr, flush=True)
        return {**c, "failed": str(e)}
    r = {**c, "T_K": [s["T_K"] for s in p["stages"]],
         "distillate_flow_kmol_h": {i: p["D_mol_s"] * v / KMOL_H for i, v in zip(c["ids"], p["x_D"])},
         "bottoms_flow_kmol_h": {i: p["B_mol_s"] * v / KMOL_H for i, v in zip(c["ids"], p["x_B"])},
         "reflux_ratio_reached": p["stages"][0]["L_mol_s"] / p["D_mol_s"], "condenser_kW": p["Q_condenser_W"] / 1000,
         "reboiler_kW": p["Q_reboiler_W"] / 1000, "scaled_residual": info["scaled_residual"], "solver": info["solver"]}
    print(f"{c['id']}: T {r['T_K'][0]:.4f} / {r['T_K'][-1]:.4f} K, R {r['reflux_ratio_reached']:.5f}, D {p['D_mol_s'] / KMOL_H:.6f} kmol/h, "
          f"Qc {r['condenser_kW']:.4f}, Qr {r['reboiler_kW']:.4f} kW, {info['solver']} {info['scaled_residual']:.1e} ({time.time() - t0:.1f} s)", file=sys.stderr, flush=True)
    return r


def main():
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    with ProcessPoolExecutor(3) as pool:
        done = list(pool.map(run, [c for c in CASES if not only or c["id"] in only]))
    if "--write" in sys.argv:
        OUT.write_text(json.dumps({"about": "reference_condenser_temperature.py (reference_mesh.Column; no code shared with src/): a stabiliser given "
                                            "its condenser temperature and a reflux ratio; decision 2026-12-22-06", "cases": done}, indent=1) + "\n")
        print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
