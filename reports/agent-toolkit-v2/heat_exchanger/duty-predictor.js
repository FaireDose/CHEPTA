// Experimental first guess for zero-pressure-drop counterflow exchangers.
// All enthalpies are flow rates in kW. The caller verifies every returned guess.
export function predictDuty(hot, cold, target, heatAt) {
  const low = cold.T_K;
  const high = hot.T_K - target;
  if (!(high > low)) return null;
  const at = T => {
    const Q = hot.H_kW - heatAt("hot", T + target) + heatAt("cold", T) - cold.H_kW;
    if (!Number.isFinite(Q)) throw new RangeError("nonfinite heat curve");
    return Q;
  };
  const steps = 16;
  const temperatures = Array.from({length: steps + 1}, (_, i) => low + (high - low) * i / steps);
  const values = temperatures.map(at);
  let best = Math.min(...values);
  // Refine sampled valleys, including the two end intervals. Nonsmooth phase
  // boundaries may be minima. The true CHEPTA profile decides acceptance.
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i <= steps; ++i) {
    if ((i > 0 && values[i] > values[i-1]) || (i < steps && values[i] > values[i+1])) continue;
    let a = temperatures[Math.max(0, i-1)], b = temperatures[Math.min(steps, i+1)];
    let x = b-g*(b-a), y = a+g*(b-a), fx = at(x), fy = at(y);
    for (let k = 0; k < 20 && b-a > 1e-5; ++k) {
      if (fx <= fy) {
        b = y; y = x; fy = fx; x = b-g*(b-a); fx = at(x);
      } else {
        a = x; x = y; fx = fy; y = a+g*(b-a); fy = at(y);
      }
    }
    best = Math.min(best, fx, fy);
  }
  return best > 0 && Number.isFinite(best) ? best : null;
}
