/**
 * Random mixtures of salts, water and methanol or ethanol through electrolyte NRTL (decision 2026-12-31-05): how many calculate, why the others do not, and whether every answer is
 * sound: found again from its enthalpy and its vapour fraction, equal pressures in both phases, no alcohol above the pressure of its pure liquid, a heat capacity between 1.5 and 5 kJ/(kg K), more heat always hotter.
 *
 *   node validation/salts_with_alcohol_random.mjs [count] [part of parts, for example 1/4]
 */
import { system } from "../src/index.js";
import { isCheptaError } from "../src/util/errors.js";

const [count = "500", part = "1/1"] = process.argv.slice(2), [me, of] = part.split("/").map(Number);
let seed = 20261231;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = a => a[Math.floor(random() * a.length)];
const SALTS = ["NaCl", "KCl", "CaCl2", "CH3COOK", "CH3COONa", "NaOH", "Na2SO4", "K2SO4", "Na2CO3", "(NH4)2SO4", "KNO3", "NH4Cl", "MgCl2", "KOH", "LiCl"];
const PURE = Object.fromEntries(["ethanol", "methanol"].map(id => [id, system({ components: [id], model: "ideal" })]));
const slowest = [];
const why = new Map(), bad = [], cps = [];
let done = 0, tried = 0;
for (let k = 0; k < +count; k++) {
  const alcohol = pick(["ethanol", "ethanol", "methanol"]), two = random() < 0.25, salts = [...new Set([pick(SALTS), ...(two ? [pick(SALTS)] : [])])];
  const x = random() < 0.3 ? 0.05 * random() : 0.95 * random(), m = salts.map(() => 10 ** (-1.5 + 2 * random())), T = 278.15 + 90 * random(), kg = 1 + x / (1 - x) / 0.018015268 * (alcohol === "ethanol" ? 0.04606844 : 0.03204186);
  if (k % of !== me - 1) continue;
  tried++;
  const time = (what, f) => { const t0 = performance.now(); try { return f(); } finally { slowest.push([Math.round(performance.now() - t0), what, text]); } };
  const n = [1 / 0.018015268, x / (1 - x) / 0.018015268, ...m.map(v => v * kg)], F = n.reduce((a, b) => a + b, 0), z = n.map(v => v / F), text = `${salts.map((s, i) => `${m[i].toFixed(2)} ${s}`).join(" + ")}, ${(100 * x).toFixed(1)} mol % ${alcohol}, ${(T - 273.15).toFixed(0)} °C`;
  try {
    const sys = system({ components: ["water", alcohol, ...salts], model: "ENRTL" }), P = 101.325, a = time("T", () => sys.flash({ z, T, P }));
    done++;
    const liquid = a.phases.find(p => p.type === "liquid"), vapour = a.phases.find(p => p.type === "vapour");
    if (vapour && liquid) { const p = sys.bubbleP(liquid.composition, a.T); if (Math.abs(p.P / P - 1) > 1e-6) bad.push(`${text}: pressures differ by ${(p.P / P - 1).toExponential(1)}`); }
    const y = vapour?.composition[1] ?? 0, own = y ? PURE[alcohol].psat(a.T)[0] : 0;
    if (y * P > own * (1 + 1e-6)) bad.push(`${text}: ${(y * P).toFixed(1)} kPa of ${alcohol} over a liquid, its pure liquid has ${own.toFixed(1)}`);
    let again; try { again = time("H", () => sys.flash({ z, P, H: a.H_J_mol })); } catch (e) { bad.push(`${text}: not found again from its enthalpy: ${e.message.slice(0, 120)}`); continue; }
    if (Math.abs(again.T - a.T) > 1e-4) bad.push(`${text}: from its enthalpy ${again.T.toFixed(3)} K, not ${a.T.toFixed(3)}`);
    if (vapour && liquid) try { const q = time("VF", () => sys.flash({ z, P, VF: a.VF })); if (Math.abs(q.T - a.T) > 1e-3) bad.push(`${text}: from its vapour fraction ${q.T.toFixed(3)} K, not ${a.T.toFixed(3)}`); } catch (e) { bad.push(`${text}: not found again from its vapour fraction: ${e.message.slice(0, 120)}`); }
    if (liquid) {
      const M = liquid.composition.reduce((s, v, i) => s + v * sys.MW[i], 0), h = t => sys.enthalpy("liquid", t, P, liquid.composition), cp = (h(a.T + 0.5) - h(a.T - 0.5)) / M; cps.push(cp);
      if (!(cp > 1.5 && cp < 5)) bad.push(`${text}: heat capacity ${cp.toFixed(2)} kJ/(kg K)`);
      let last = -Infinity; for (let t = 275; t < 372; t += 8) { const v = h(t); if (!(v > last)) { bad.push(`${text}: the enthalpy falls at ${t} K`); break; } last = v; }
    }
  } catch (e) {
    if (!isCheptaError(e)) { bad.push(`${text}: ${e.stack}`); continue; }
    const key = `${e.code}: ${e.code === "OUT_OF_RANGE" && /no measured values/.test(e.message) ? "no measured values of the pair, above 5 mol %" : /too concentrated/.test(e.message) ? "too concentrated" : /compared with measured values up to/.test(e.message) ? "more alcohol than compared" : e.code === "PHASE_SPLIT" ? "two liquids" : /known as one liquid/.test(e.message) ? "CaCl2, too strong for so little alcohol" : e.message.slice(0, 110)}`;
    why.set(key, (why.get(key) ?? 0) + 1);
    if (["NO_CONVERGENCE"].includes(e.code)) bad.push(`${text}: ${e.message.slice(0, 160)}`);
  }
}
console.log(JSON.stringify({ tried, calculated: done, not: Object.fromEntries(why), slowest_ms: slowest.sort((a, b) => b[0] - a[0]).slice(0, 14).map(q => q.join(" ")), cp: [Math.min(...cps), Math.max(...cps)].map(v => +v.toFixed(2)), wrong: bad }, null, 1));
