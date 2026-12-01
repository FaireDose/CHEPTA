"""Bound unknown quantities using linear observations and declared variable bounds."""
import argparse


from common import emit, load, number, run


def solve(doc):
    import numpy as np
    from scipy.optimize import linprog

    variables = doc["variables"]
    names = list(variables)
    if not names:
        raise ValueError("at least one variable is required")
    bounds = []
    for name, variable in variables.items():
        if not variable.get("unit"):
            raise ValueError(f"missing unit for {name}")
        low, high = variable["bounds"]
        bounds.append(tuple(None if v is None else number(v) for v in (low, high)))
        if low is not None and high is not None and low > high:
            raise ValueError(f"reversed bounds for {name}")
    rows = []
    for obs in doc["observations"]:
        if not obs.get("source") or not obs.get("unit"):
            raise ValueError("each observation needs a source and equation unit")
        terms = obs["coefficients"]
        if set(terms) - set(names):
            raise ValueError(f"undeclared variable in {obs['id']}")
        row = [number(terms.get(name, 0)) for name in names]
        tol = number(obs.get("tolerance", 0))
        if tol < 0:
            raise ValueError("negative observation tolerance")
        rows.append((obs["id"], row, number(obs["value"]), tol))
    if len(set(r[0] for r in rows)) != len(rows):
        raise ValueError("observation IDs must be unique")

    def optimize(cost, active):
        a, b = [], []
        for _, vector, value, tol in active:
            a.extend([vector, [-v for v in vector]])
            b.extend([value + tol, -value + tol])
        result = linprog(cost, A_ub=a or None, b_ub=b or None, bounds=bounds, method="highs")
        if result.status not in (0, 2, 3):
            raise RuntimeError(result.message)
        return result

    zero = np.zeros(len(names))
    if optimize(zero, rows).status == 2:
        # Deletion filter: one irreducible conflicting subset, conditional on fixed bounds.
        conflict = list(rows)
        for row in rows:
            trial = [r for r in conflict if r[0] != row[0]]
            if optimize(zero, trial).status == 2:
                conflict = trial
        return {"status": "inconsistent", "conflicting_observations_with_bounds": [r[0] for r in conflict]}
    report = {}
    for index, name in enumerate(names):
        c = zero.copy()
        c[index] = 1
        low, high = optimize(c, rows), optimize(-c, rows)
        lo = float(low.fun) if low.success else None
        hi = float(-high.fun) if high.success else None
        precision = number(variables[name].get("resolution", 1e-8))
        if precision < 0:
            raise ValueError("negative resolution")
        status = "unbounded" if None in (lo, hi) else "bounded"
        if status == "bounded" and hi - lo <= precision:
            status = "resolved_at_declared_precision"
        report[name] = {"min": lo, "max": hi, "unit": variables[name]["unit"], "status": status}
        if status != "resolved_at_declared_precision":
            report[name]["next_observation"] = variables[name].get("measure", f"Seek an independent observation of {name}.")
    return {"status": "feasible", "variables": report,
            "observation_sources": {obs["id"]: obs["source"] for obs in doc["observations"]},
            "conditioned_on_bounds": {name: variable["bounds"] for name, variable in variables.items()}}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("model")
    result = solve(load(p.parse_args().model))
    emit(result)
    return int(result["status"] == "inconsistent")


if __name__ == "__main__":
    run(main)
