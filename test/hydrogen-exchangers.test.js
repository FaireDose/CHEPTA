// Exchangers with hydrogen-rich gas (decision 2026-12-26-09): rule A calculated again with the engine's own gas properties and compared
// with validation/python/hydrogen_exchangers.py. The rule missed its goal (9 of 12, 10 were needed), so it is NOT in src/cost: the
// function below is the proposed one, and the test keeps both sides and the verdict from drifting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pure } from "../src/thermo/pure.js";
import { wilke } from "../src/units/kinetic-reactors.js";
import { overall } from "../src/cost/sizes.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const data = read("validation/data/cost/hydrogen-exchangers.json"), py = read("validation/data/cost/hydrogen-exchangers-test.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);

/** Conductivity of a gas mixture (Mason and Saxena: Wilke's weights on the conductivities), Lienhard and Lienhard, eq. (11.119c). */
const mixtureK = (y, mu, k, M) => y.reduce((s, yi, i) => s + yi * k[i] / y.reduce((d, yj, j) => d + yj * (1 + Math.sqrt(mu[i] / mu[j]) * (M[j] / M[i]) ** 0.25) ** 2 / Math.sqrt(8 * (1 + M[i] / M[j])), 0), 0);
function props(z, T, P) {
  const ids = Object.keys(z).filter(i => z[i] > 0), n = ids.reduce((s, i) => s + z[i], 0), y = ids.map(i => z[i] / n), c = ids.map(i => pure(i)), M = c.map(p => p.MW);
  const get = name => c.map(p => p.property(name, T)), mu = get("vapourViscosity"), k = get("vapourThermalConductivity"), Mm = y.reduce((s, v, i) => s + v * M[i], 0);
  return { rho: Mm * P / (8.314462618 * T), mu: wilke(y, mu, M), k: mixtureK(y, mu, k, M), cp: 1000 * y.reduce((s, v, i) => s + v * get("idealGasHeatCapacity")[i], 0) / Mm };
}
/** Rule A: Gnielinski, eq. (7.41) and (7.42), in a 20 mm tube at rho u² = 120 Pa, the flow CHEPTA takes for every gas. */
function film({ rho, mu, k, cp }) {
  const Re = Math.sqrt(120 * rho) * 0.020 / mu, Pr = mu * cp / k, f = (1.82 * Math.log10(Re) - 1.64) ** -2;
  return f / 8 * (Re - 1000) * Pr / (1 + 12.7 * Math.sqrt(f / 8) * (Pr ** (2 / 3) - 1)) * k / 0.020;
}

test("the film equation gives the printed value for air: Table 1.1, 45 W/(m² K) at 10 m/s in a 20 mm tube, within 10 %", () => {
  near(film(props({ nitrogen: 0.79, oxygen: 0.21 }, 293.15, 101.325)), 45, 0.1, "air");
});

test("rule A with the engine's gas properties: the same coefficients as Python on every covered exchanger against water", () => {
  let n = 0;
  for (const r of py.exchangers.filter(e => e.covered)) {
    const x = data.exchangers.find(e => e.id === r.id);
    if (x.cold !== "water") continue;
    const gas = 1 / film(props(x.hot.z, (x.hot.T_in_K + x.hot.T_out_K) / 2, x.hot.P_kPa)) + 0.0003;
    const water = 1 / overall("water", "water") / 2;   // one water side as src/cost/sizes.js has it
    near(1 / (gas + water), r.A.U, 1e-3, r.id); n++;
  }
  assert.equal(n, 8);
});

test("the verdict: 9 of 12 inside a factor of 2, one short of the goal set before; coverage follows the limits of the rule", () => {
  const cov = py.exchangers.filter(e => e.covered), inside = cov.filter(e => e.A.area_ratio >= 0.5 && e.A.area_ratio <= 2);
  assert.deepEqual([inside.length, cov.length, py.passed], [9, 12, false]);
  assert.deepEqual(py.inside_factor_2.today.all, [2, 12]);
  const rich = s => typeof s === "object" && s.z.hydrogen / Object.values(s.z).reduce((a, b) => a + b, 0) >= 0.5;
  for (const x of data.exchangers) {
    const sides = [x.hot, x.cold].filter(rich);
    assert.equal(py.exchangers.find(e => e.id === x.id).covered, sides.length > 0 && sides.every(s => s.P_kPa >= 1000), x.id);
    assert.ok(data.sources[x.source] && x.where && x.basis, x.id);
  }
});

test("HE4 and HE5: today's error is as much the temperature difference as the coefficient", () => {
  for (const [id, u, dT] of [["HE4", 2.0, 2.35], ["HE5", 2.0, 2.67]]) {
    const m = py.methanol_plant[id];
    near(m.paper.U / m.today.U, u, 0.05, `${id} coefficient`); near(m.paper.dT_K / m.simulated.dT_K, dT, 0.01, `${id} temperature difference`);
  }
});
