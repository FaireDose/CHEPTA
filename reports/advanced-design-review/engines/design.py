"""Numerical design functions. Equations, units and sources in REVIEW.md and SOURCES.md."""

import numpy as np
from scipy.integrate import solve_bvp, solve_ivp
from scipy.optimize import brentq, least_squares, minimize


def bracketed_spec(evaluate, bracket, target, tolerance):
    """Solve a scalar design spec on one feasible branch and retain the trials."""
    a, b = bracket
    if not np.isfinite([a, b, target, tolerance]).all() or a >= b or tolerance <= 0:
        raise ValueError("Invalid bracket, target or tolerance.")
    trials = {}

    def error(setting):
        if setting not in trials:
            value = float(evaluate(setting))
            if not np.isfinite(value):
                raise ValueError(f"Nonfinite observation at {setting}")
            trials[setting] = value
        return trials[setting] - target

    root = brentq(error, a, b, xtol=1e-10, rtol=1e-13)
    if abs(error(root)) > tolerance:
        raise ValueError(f"Bracket closed across a jump. Residual {error(root)}")
    return dict(
        setting=root,
        reached=trials[root],
        target=target,
        residual=error(root),
        trials=[dict(setting=x, value=y) for x, y in trials.items()],
    )


def continue_design(
    residual, x0, bounds, scales, tolerance=1e-7, step=0.25, min_step=1e-4
):
    """Follow a square flowsheet residual R(x,lambda)=0 from lambda=0 to 1.
    scales are positive physical reference values for each equation. Reports
    local numerical rank and fails on a locally singular final operating point.
    Model callbacks must define residuals throughout their bounds.
    """
    x = np.asarray(x0, dtype=float)
    scale = np.asarray(scales, dtype=float)
    if (
        x.ndim != 1
        or x.size == 0
        or x.shape != scale.shape
        or np.any(scale <= 0)
        or not np.isfinite(scale).all()
        or not 0 < min_step <= step <= 1
        or not np.isfinite(tolerance)
        or tolerance <= 0
    ):
        raise ValueError("Invalid square system, scaling or steps.")

    def scaled(v, progress):
        raw = np.asarray(residual(v, progress), dtype=float)
        if raw.shape != x.shape or not np.isfinite(raw).all():
            raise ValueError("An equation is missing or produced a nonfinite residual.")
        return raw / scale

    progress = 0.0
    history = []
    target = 0.0
    while True:
        fit = least_squares(
            scaled,
            x,
            args=(target,),
            bounds=bounds,
            method="trf",
            x_scale="jac",
            gtol=1e-13,
            ftol=1e-13,
            xtol=1e-13,
            max_nfev=250,
        )
        norm = float(max(abs(fit.fun)))
        rank = int(np.linalg.matrix_rank(fit.jac))
        ok = bool(fit.success and norm <= tolerance and rank == x.size)
        history.append(dict(progress=target, residual=norm, rank=rank, accepted=ok))
        if ok:
            x, progress = fit.x, target
            if progress == 1:
                return dict(x=x.tolist(), history=history, residual=norm)
            step = min(1 - progress, 1.5 * step) if progress else step
        else:
            step *= 0.5
            if target == 0 or step < min_step:
                raise ValueError(
                    f"Continuation stopped at {target:g}: rank {rank}, residual {norm:g}"
                )
        target = min(1, progress + step)


def packed_absorber(
    height_m, area_m2, gas_mol_s, liquid_mol_s, kg_a, kl_a, slope, gas_in, liquid_in=0.0
):
    """Isothermal dilute, one transferring solute. Concentrations are solute per
    mole of inert carrier. K coefficients are mol/(m3 s unit driving ratio).
    Equilibrium is Y*=slope*X. Coordinate increases upwards with the gas.
    """
    positive = [height_m, area_m2, gas_mol_s, liquid_mol_s, kg_a, kl_a, slope]
    if (
        not np.isfinite(positive + [gas_in, liquid_in]).all()
        or min(positive) <= 0
        or min(gas_in, liquid_in) < 0
    ):
        raise ValueError(
            "Invalid flows, transfer coefficients, geometry or feed ratios."
        )
    overall = 1 / (1 / kg_a + slope / kl_a)

    def rates(h, y):
        transfer = area_m2 * overall * (y[0] - slope * y[1])
        return np.vstack((-transfer / gas_mol_s, -transfer / liquid_mol_s))

    def boundary(left, right):
        return [left[0] - gas_in, right[1] - liquid_in]

    grid = np.linspace(0, height_m, 21)
    sol = solve_bvp(
        rates,
        boundary,
        grid,
        np.tile([[gas_in], [liquid_in]], (1, len(grid))),
        tol=1e-9,
    )
    if not sol.success:
        raise ValueError(sol.message)
    g, l = sol.sol(grid)
    transferred = gas_mol_s * (gas_in - g[-1])
    residual = transferred - liquid_mol_s * (l[0] - liquid_in)
    if (
        not np.isfinite(sol.y).all()
        or np.min(sol.y) < -1e-10
        or abs(residual) > 1e-8 * max(1, abs(transferred))
    ):
        raise ValueError("Unphysical absorber profile or open solute balance.")
    return dict(
        gas_out=float(g[-1]),
        liquid_out=float(l[0]),
        transfer_mol_s=float(transferred),
        balance_mol_s=float(residual),
        height_m=grid.tolist(),
        Y=g.tolist(),
        X=l.tolist(),
    )


def kinetic_pfr(stoich, rates, inlet_mol_s, volume_m3, *, atol=1e-10, rtol=1e-8):
    """Isothermal PFR, dF/dV=nu*r. Column j is reaction j. Caller supplies rates
    in mol/(m3 s) and any state-dependent concentrations. Integrate species flows as well as extents so the error control resolves
    depleted species. Audit species against the integrated extents.
    """
    nu = np.asarray(stoich, dtype=float)
    feed = np.asarray(inlet_mol_s, dtype=float)
    if (
        nu.ndim != 2
        or nu.shape[0] != feed.size
        or feed.ndim != 1
        or nu.shape[1] == 0
        or np.any(feed < 0)
        or not np.isfinite(nu).all()
        or not np.isfinite(feed).all()
        or not np.isfinite([volume_m3, rtol, atol]).all()
        or min(volume_m3, rtol, atol) <= 0
    ):
        raise ValueError("Invalid stoichiometry, inlet or tolerances.")

    def rhs(v, state):
        # A stiff solver may sample trial states off the feasible manifold.
        # The supplied rate law must specify its own behaviour on those states.
        rate = np.asarray(rates(v, state[: feed.size]), dtype=float)
        if rate.shape != (nu.shape[1],) or not np.isfinite(rate).all():
            raise ValueError("One finite rate is required per reaction.")
        return np.concatenate((nu @ rate, rate))

    initial = np.r_[feed, np.zeros(nu.shape[1])]
    result = solve_ivp(rhs, (0, volume_m3), initial, method="BDF", rtol=rtol, atol=atol)
    flows = result.y[: feed.size]
    extent = result.y[feed.size :]
    closure = flows - feed[:, None] - nu @ extent
    if np.max(abs(closure)) > 10 * (atol + rtol * np.max(abs(flows))):
        raise ValueError("PFR species and extents do not close.")
    if not result.success or not np.isfinite(flows).all() or np.min(flows) < -10 * atol:
        raise ValueError(f"PFR failed physical profile check: {result.message}")
    return dict(
        outlet_mol_s=flows[:, -1].tolist(),
        extent_mol_s=extent[:, -1].tolist(),
        n_steps=len(result.t) - 1,
        min_flow_mol_s=float(np.min(flows)),
    )


def pinch_targets(streams, delta_T_min_K):
    """Network utility targets from a shifted-temperature cascade. Each stream
    (Tsupply_K,Ttarget_K,duty_kW,kind) has positive duty and kind hot or cold.
    Equal temperatures specify latent duty. Split curves into consistent
    piecewise-linear enthalpy segments before passing streams with variable Cp.
    """
    if not np.isfinite(delta_T_min_K) or delta_T_min_K <= 0 or not streams:
        raise ValueError("Supply streams and positive minimum approach.")
    segments = []
    latent = {}
    levels = set()
    released = needed = 0.0
    for a, b, q, kind in streams:
        if (
            kind not in ("hot", "cold")
            or not np.isfinite([a, b, q]).all()
            or min(a, b, q) <= 0
        ):
            raise ValueError("Invalid temperatures, duty or stream kind.")
        sign = 1 if kind == "hot" else -1
        if sign * (a - b) < 0:
            raise ValueError("Temperature direction disagrees with hot/cold label.")
        shift = -sign * delta_T_min_K / 2
        hi, lo = max(a, b) + shift, min(a, b) + shift
        levels.update((hi, lo))
        if hi == lo:
            latent[hi] = latent.get(hi, 0.0) + sign * q
        else:
            segments.append((lo, hi, sign * q / (hi - lo)))
        released += q if sign == 1 else 0
        needed += q if sign == -1 else 0
    ordered = sorted(levels, reverse=True)
    records = []
    current = 0.0
    for i, t in enumerate(ordered):
        if i:
            top = ordered[i - 1]
            current += (top - t) * sum(
                cp for lo, hi, cp in segments if hi >= top and lo <= t
            )
        before = current
        current += latent.get(t, 0.0)
        records.append([t, before, current])
    hot = max(0.0, -min(min(before, after) for _, before, after in records))
    cold = current + hot
    return dict(
        hot_utility_kW=hot,
        cold_utility_kW=cold,
        heat_recovered_kW=released - cold,
        balance_kW=hot + released - cold - needed,
        cascade=[
            dict(shifted_T_K=t, above_kW=a + hot, below_kW=b + hot)
            for t, a, b in records
        ],
    )


def optimize_design(objective, margins, x0, bounds, *, tolerance=1e-7):
    """SLSQP local constrained design. Each user-scaled margin must be >=0.
    Evaluate the objective and physical constraints again at the returned design.
    """

    def checked_margins(x):
        m = np.atleast_1d(np.asarray(margins(x), dtype=float))
        if m.ndim != 1 or m.size == 0 or not np.isfinite(m).all():
            raise ValueError("Expected finite inequality margins.")
        return m

    if not np.isfinite(tolerance) or tolerance <= 0:
        raise ValueError("Invalid feasibility tolerance.")
    res = minimize(
        objective,
        x0,
        method="SLSQP",
        bounds=bounds,
        constraints=[dict(type="ineq", fun=checked_margins)],
        options=dict(ftol=1e-11, maxiter=300),
    )
    m = checked_margins(res.x)
    obj = float(objective(res.x))
    if not res.success or not np.isfinite(obj) or min(m) < -tolerance:
        raise ValueError(f"Constrained optimization failed: {res.message}; margins {m}")
    return dict(x=res.x.tolist(), objective=obj, margins=m.tolist(), iterations=res.nit)


def tube_rating(
    diameter_m,
    length_m,
    velocity_m_s,
    rho_kg_m3,
    mu_Pa_s,
    k_W_mK,
    cp_J_kgK,
    roughness_m=0.0,
    darcy_factor=None,
):
    """Fully developed turbulent single-phase round tube, constant properties.
    Darcy friction via Colebrook or supplied Darcy f. Straight-tube losses only.
    See SOURCES.md for Gnielinski and Colebrook. h is the inside film coefficient.
    """
    props = [diameter_m, length_m, velocity_m_s, rho_kg_m3, mu_Pa_s, k_W_mK, cp_J_kgK]
    if (
        not np.isfinite(props + [roughness_m]).all()
        or min(props) <= 0
        or not 0 <= roughness_m / diameter_m < 0.05
    ):
        raise ValueError("Invalid tube geometry or properties.")
    re = rho_kg_m3 * velocity_m_s * diameter_m / mu_Pa_s
    pr = cp_J_kgK * mu_Pa_s / k_W_mK
    if not (1e4 <= re <= 5e6 and 0.5 <= pr <= 2000):
        raise ValueError("Outside this turbulent tube model's Re or Pr envelope.")
    fd = darcy_factor
    if fd is None:
        rel = roughness_m / diameter_m
        invsqrt = brentq(
            lambda u: u + 2 * np.log10(rel / 3.7 + 2.51 * u / re), 1.0, 20.0
        )
        fd = 1 / invsqrt**2
    if not np.isfinite(fd) or not 0 < fd < 1:
        raise ValueError("Invalid Darcy friction factor.")
    nu = (
        (fd / 8) * (re - 1000) * pr / (1 + 12.7 * np.sqrt(fd / 8) * (pr ** (2 / 3) - 1))
    )
    return dict(
        Re=re,
        Pr=pr,
        Darcy_f=fd,
        Nu=float(nu),
        h_W_m2K=float(nu * k_W_mK / diameter_m),
        delta_P_Pa=fd * (length_m / diameter_m) * rho_kg_m3 * velocity_m_s**2 / 2,
    )
