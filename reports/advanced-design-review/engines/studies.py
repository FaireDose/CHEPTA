"""Small Lab studies for parameter estimation and transient inventory. See SOURCES.md."""

import numpy as np
from scipy.integrate import solve_ivp
from scipy.optimize import least_squares


def calibration(predict, fit_rows, check_rows, initial, bounds):
    """Fit independent measurements by their supplied standard uncertainties.
    Rows are (study_id, inputs, observed_value, positive_sigma). Keep complete
    study IDs disjoint. The caller establishes independence and model validity.
    """
    if not fit_rows or not check_rows:
        raise ValueError("Both calibration and independent check studies are required.")
    if {r[0] for r in fit_rows} & {r[0] for r in check_rows}:
        raise ValueError("Calibration and check rows share a study.")
    for _, _, y, sigma in [*fit_rows, *check_rows]:
        if not np.isfinite([y, sigma]).all() or sigma <= 0:
            raise ValueError("Supply finite measurements and positive uncertainties.")

    def standardized(theta, rows):
        residuals = np.array(
            [(predict(theta, x) - y) / s for _, x, y, s in rows], dtype=float
        )
        if not np.isfinite(residuals).all():
            raise ValueError("Nonfinite prediction.")
        return residuals

    fit = least_squares(
        standardized, initial, args=(fit_rows,), bounds=bounds, x_scale="jac"
    )
    singular = np.linalg.svd(fit.jac, compute_uv=False)
    if not fit.success or np.linalg.matrix_rank(fit.jac) < len(initial):
        raise ValueError("Parameters are locally unidentifiable or the fit failed.")
    errors = standardized(fit.x, check_rows)
    return dict(
        parameters=fit.x.tolist(),
        singular_values=singular.tolist(),
        fit_standardized_rms=float(np.sqrt(np.mean(fit.fun**2))),
        check_standardized_rms=float(np.sqrt(np.mean(errors**2))),
        check_standardized_residuals=errors.tolist(),
        bound_active=fit.active_mask.tolist(),
    )


def tank_transient(
    area_m2,
    valve_m25_s,
    initial_level_m,
    initial_fraction,
    feed_m3_s,
    feed_fraction,
    duration_s,
):
    """Constant-density, well-mixed liquid tank, constant feed on one time interval.
    dV/dt=qin-qout; d(Vx)/dt=qin*xin-qout*x. Algebraic head relation
    qout=kv*sqrt(V/A), kv in m^(5/2)/s. Call successive intervals for feed steps.
    """
    vals = [
        area_m2,
        valve_m25_s,
        initial_level_m,
        initial_fraction,
        feed_m3_s,
        feed_fraction,
        duration_s,
    ]
    if (
        not np.isfinite(vals).all()
        or min(area_m2, valve_m25_s, initial_level_m, duration_s) <= 0
        or feed_m3_s < 0
        or not 0
        <= min(initial_fraction, feed_fraction)
        <= max(initial_fraction, feed_fraction)
        <= 1
    ):
        raise ValueError("Invalid tank or feed.")
    v0 = area_m2 * initial_level_m
    # In a dry tank x is undefined. Stop the integration at a declared inventory floor.
    floor = 1e-8 * v0

    def dry(t, y):
        return y[0] - floor

    dry.terminal = True
    dry.direction = -1

    def rhs(t, y):
        v, solute = y
        bounded_v = max(v, floor)
        out = valve_m25_s * np.sqrt(bounded_v / area_m2)
        return [feed_m3_s - out, feed_m3_s * feed_fraction - out * solute / bounded_v]

    sol = solve_ivp(
        rhs,
        (0, duration_s),
        [v0, v0 * initial_fraction],
        events=dry,
        method="Radau",
        rtol=1e-9,
        atol=[1e-12 * v0, 1e-12 * v0],
    )
    if not sol.success or sol.t_events[0].size:
        raise ValueError(
            "Inventory reaches the dry operating limit or integration failed."
        )
    v, m = sol.y
    if not np.isfinite(sol.y).all() or min(m / v) < -1e-9 or max(m / v) > 1 + 1e-9:
        raise ValueError("Unphysical inventory.")
    return dict(
        time_s=sol.t.tolist(),
        level_m=(v / area_m2).tolist(),
        fraction=(m / v).tolist(),
        outlet_m3_s=(valve_m25_s * np.sqrt(v / area_m2)).tolist(),
    )
