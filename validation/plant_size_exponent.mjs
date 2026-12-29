/**
 * Does one exponent for the size of a plant agree with CHEPTA's own price rules? (docs/decisions/2026-12-29-01-complete-process.md)
 *
 * GOAL, written and committed before the first run: the plant cost by type of machine of the five published plants (validation/fixtures/cost-plants.json), priced
 * again at half and at one and a half times the size, lies within ±15 % of  plant cost × size^0.65  in at least 8 of the 10 cases.
 * How a machine grows: flow, power, duty, area, volume, packing and number of tubes with the size; the diameter of a column with its square root, height and trays
 * stay; diameter and length of a vessel with the cube root; pressures stay. A machine that has no price at one of the sizes is left out at all of them and named.
 * This is a check of the exponent against our own rules, not against real plants.
 *   node validation/plant_size_exponent.mjs
 */
import { readFileSync } from "node:fs";
import { pricePlant } from "../src/cost/plant.js";

const load = f => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8")), N = load("data/cost/process-ranges.json").exponents.plant.value;
const LINEAR = ["shaft_kW", "train_kW", "area_m2", "volume_m3", "methanol_t_day", "packing_m3", "flow_m3_h", "duty_kW", "mixer_kW", "value", "tubes"];
const grown = (m, s) => {
  const z = { ...m.size }, column = /column/.test(m.kind);
  for (const k of LINEAR) if (typeof z[k] === "number") z[k] *= s;
  if (typeof z.diameter_m === "number") z.diameter_m *= column ? Math.sqrt(s) : Math.cbrt(s);
  if (!column && typeof z.length_m === "number") z.length_m *= Math.cbrt(s);
  if (typeof z.shell_diameter_m === "number") z.shell_diameter_m *= Math.sqrt(s);
  return { ...m, size: z };
};
let inside = 0, all = 0;
export const cases = [];
for (const [name, p] of Object.entries(load("fixtures/cost-plants.json").plants)) {
  const sizes = [0.5, 1, 1.5], runs = sizes.map(s => pricePlant(p.machines.map(m => grown(m, s)))), out = new Set(runs.flatMap(r => r.missing.map(m => m.id)));
  const cost = sizes.map(s => pricePlant(p.machines.filter(m => !out.has(m.id)).map(m => { const { serves, drives, ...x } = grown(m, s); return { ...x, ...(serves && ![serves].flat().some(i => out.has(i)) ? { serves } : {}), ...(drives && ![drives].flat().some(i => out.has(i)) ? { drives } : {}) }; })).installed.by_type.price);
  for (const [i, s] of [[0, 0.5], [2, 1.5]]) {
    const ratio = cost[i] / cost[1], error = s ** N / ratio - 1, ok = Math.abs(error) <= 0.15;
    inside += ok; all++; cases.push({ name, s, ratio, error });
    console.log(`${name.padEnd(16)} size × ${s}: our prices × ${ratio.toFixed(3)}, exponent ${(Math.log(ratio) / Math.log(s)).toFixed(2)}; with ${N}: × ${(s ** N).toFixed(3)}, ${(100 * error).toFixed(0)} % ${ok ? "inside" : "MISS"}${i === 0 && out.size ? `; left out: ${[...out].join(", ")}` : ""}`);
  }
}
console.log(`${inside} of ${all} within ±15 % (goal: 8)`);
