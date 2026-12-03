"""Diagnostic two-liquid equilibrium using CHEPTA fugacities. See SOURCES.md."""

import json
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares
from scipy.special import expit, logit, xlogy


@contextmanager
def chepta_eos(core, config):
    """Reuse a single Node process for one EOS. Pressure in kPa, temperature in K."""
    bridge = Path(__file__).with_name("eos_bridge.mjs")
    with subprocess.Popen(
        ["node", str(bridge), str(Path(core).resolve())],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    ) as proc:

        def call(**request):
            proc.stdin.write(json.dumps(request, allow_nan=False) + "\n")
            proc.stdin.flush()
            line = proc.stdout.readline()
            if not line:
                raise RuntimeError("CHEPTA EOS worker stopped")
            result = json.loads(line)
            if "error" in result:
                raise ValueError(f"{result.get('code')}: {result['error']}")
            return result

        try:
            call(op="system", config=config)
            yield call
        finally:
            proc.stdin.close()


def two_liquid_candidate(eos, z, T, P):
    """Resolve one unstable liquid feed. Reject trivial splits and unstable daughters.

    Logit variables split each component inventory between two phases. This makes
    material balance exact and the Newton iterates stay in the composition simplex.
    Equality of log fugacities supplies the remaining equations. Stability uses
    CHEPTA's finite set of trial compositions. This is a local diagnostic for TP.
    """
    z = np.asarray(z, dtype=float)
    if (
        z.ndim != 1
        or not np.isfinite(z).all()
        or np.any(z < 0)
        or not np.isclose(sum(z), 1, atol=1e-10, rtol=0)
        or not all(np.isfinite(v) and v > 0 for v in (T, P))
    ):
        raise ValueError("Supply mole fractions summing to one, positive K and kPa.")
    z = z / sum(z)
    active = z > 0

    def state(x, op="state", phase="liquid"):
        return eos(op=op, T=T, P=P, x=x.tolist(), phase=phase)

    stability = state(z, "tpd")
    if stability["stable"] or stability["trial"] is None:
        raise ValueError("No unstable parent was found by the trial-phase search.")
    trial = np.asarray(stability["trial"])[active]
    positive = trial > 0
    beta0 = min(0.25, 0.5 * min(z[active][positive] / trial[positive]))
    allocation = np.clip(beta0 * trial / z[active], 1e-12, 1 - 1e-12)

    def decode(u):
        a = np.zeros_like(z)
        b = a.copy()
        a[active] = z[active] * expit(u)
        b[active] = z[active] * expit(-u)
        return a.sum(), a / a.sum(), b / b.sum()

    def residual(u):
        _, x, y = decode(u)
        phi_x = np.asarray(state(x)["lnPhi"])[active]
        phi_y = np.asarray(state(y)["lnPhi"])[active]
        return np.log(x[active]) - np.log(y[active]) + phi_x - phi_y

    fit = least_squares(
        residual,
        logit(allocation),
        bounds=(-45, 45),
        xtol=1e-12,
        ftol=1e-12,
        gtol=1e-12,
    )
    beta, x, y = decode(fit.x)
    mismatch = float(np.max(np.abs(residual(fit.x))))
    closure = float(max(abs(z - beta * x - (1 - beta) * y)))

    def gibbs(v, root="liquid"):
        return float(sum(xlogy(v, v) + v * np.asarray(state(v, phase=root)["lnPhi"])))

    delta_g = (
        beta * gibbs(x) + (1 - beta) * gibbs(y) - min(gibbs(z), gibbs(z, "vapour"))
    )
    daughters = []
    for fraction, v in ((beta, x), (1 - beta, y)):
        root = state(v)["rootType"]
        check = state(v, "tpd")
        if root not in ("liquid", "liquid-like") or not check["stable"]:
            raise ValueError(
                f"Daughter root {root} or stability check rejected this candidate."
            )
        daughters.append(
            dict(
                fraction=float(fraction),
                x=v.tolist(),
                root=root,
                min_trial_distance=check["tm"],
            )
        )
    if (
        not fit.success
        or not np.isfinite([mismatch, closure, delta_g]).all()
        or mismatch > 1e-7
        or closure > 1e-10
        or delta_g >= -1e-10
        or min(beta, 1 - beta) < 1e-9
        or max(abs(x - y)) < 1e-5
    ):
        raise ValueError(
            "No distinct, lower-Gibbs two-liquid candidate met the residuals."
        )
    return dict(
        phases=sorted(daughters, key=lambda p: -p["fraction"]),
        delta_g_over_RT=delta_g,
        parent_trial_distance=stability["tm"],
        max_log_fugacity_error=mismatch,
        max_material_error=closure,
        solver_evaluations=fit.nfev,
    )


def _native_tp(model, ids, z, T_K, P_kPa):
    """Comparison only. Keep native branch labels and audit both component balances."""
    from thermopack.cpa import cpa
    from thermopack.pcsaft import pcsaft

    models = {"SRK-CPA": cpa, "PC-SAFT": pcsaft}
    if model not in models:
        raise ValueError("Select SRK-CPA or PC-SAFT.")
    z = np.asarray(z, dtype=float)
    if (
        len(ids) != z.size
        or z.ndim != 1
        or not np.isfinite(z).all()
        or min(z) < 0
        or not np.isclose(z.sum(), 1, atol=1e-10, rtol=0)
        or not all(np.isfinite(v) and v > 0 for v in (T_K, P_kPa))
    ):
        raise ValueError("Invalid components, composition, K or kPa.")
    engine = models[model](",".join(ids))
    flash = engine.two_phase_tpflash(T_K, 1000 * P_kPa, z.tolist())
    if flash.phase != engine.TWOPH:
        raise ValueError(
            f"ThermoPack returned phase code {flash.phase}. Two branches required."
        )
    branches = [
        {"fraction": float(a), "composition": b.tolist(), "native_label": label}
        for a, b, label in ((flash.betaL, flash.x, "x"), (flash.betaV, flash.y, "y"))
    ]
    for b in branches:
        vals = np.array(b["composition"])
        if (
            not np.isfinite(vals).all()
            or min(vals) < 0
            or abs(sum(vals) - 1) > 1e-8
            or not 0 < b["fraction"] < 1
        ):
            raise ValueError("Invalid ThermoPack phase.")
    err = max(abs(z - flash.betaL * flash.x - flash.betaV * flash.y))
    if not np.isfinite(err) or err > 1e-8 or abs(flash.betaL + flash.betaV - 1) > 1e-8:
        raise ValueError("ThermoPack phase split did not close.")
    return dict(
        model=model,
        parameter_reference="Default",
        T_K=T_K,
        P_kPa=P_kPa,
        branches=branches,
        max_material_error=float(err),
    )


def thermopack_tp(model, ids, z, T_K, P_kPa):
    """Run the native flash in isolation. Some ThermoPack failures stop the process."""
    request = json.dumps(
        [model, list(ids), np.asarray(z).tolist(), T_K, P_kPa], allow_nan=False
    )
    worker = subprocess.run(
        [sys.executable, str(Path(__file__).resolve()), "--native-tp"],
        input=request,
        text=True,
        capture_output=True,
        timeout=60,
    )
    marker = "TP_RESULT="
    rows = [
        line[len(marker) :]
        for line in worker.stdout.splitlines()
        if line.startswith(marker)
    ]
    if worker.returncode != 0 or len(rows) != 1:
        details = (worker.stdout.strip() or worker.stderr.strip()).splitlines()
        reason = details[0].strip()[:250] if details else "No result written"
        raise ValueError(f"{model} native refusal (exit {worker.returncode}): {reason}")
    return json.loads(rows[0])


if __name__ == "__main__" and sys.argv[1:] == ["--native-tp"]:
    result = _native_tp(*json.load(sys.stdin))
    print("TP_RESULT=" + json.dumps(result, allow_nan=False))
