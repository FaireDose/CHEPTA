/** The measured sets of validation/data/electrolytes/flash_measured.json, calculated with the flash: [{ name, points: [{ x, measured, calculated }] }]. */
import { readFileSync } from "node:fs";
import { system } from "../../src/system.js";
import { ionLiquid } from "../../src/thermo/electrolyte/liquid.js";
import { componentRecord } from "../../src/thermo/components.js";

export const MW_WATER = 0.018015268;
const MMHG = 101.325 / 760, PSI = 6.894757293, ATM = 101.325;
export const measuredBrines = () => JSON.parse(readFileSync(new URL("../../validation/data/electrolytes/flash_measured.json", import.meta.url)));
const systems = new Map();
let MODEL = "PITZER";
/** The ion model of the calculations that follow: "PITZER" (the default) or "ENRTL". */
export const useModel = m => { MODEL = m; };
export const usedModel = () => MODEL;
/** { sys, z } of a solution given in mol per kg of water. solids: [] switches the crystals of salts off. */
export function solution(m, solids) {
  const ids = ["water", ...Object.keys(m)], k = MODEL + ids.join() + (solids ? " dissolved" : "");
  if (!systems.has(k)) systems.set(k, system({ components: ids, model: MODEL, solids }));
  const n = [1 / MW_WATER, ...Object.values(m)], s = n.reduce((a, b) => a + b, 0);
  return { sys: systems.get(k), z: n.map(v => v / s) };
}

/** One row as { T_K, P_kPa, m, value }: mol per kg of water, SI. */
function read(set, row) {
  const o = { m: {} }, w = {};
  set.columns.forEach((c, i) => {
    const v = row[i], [unit, id] = c.split(":");
    if (c === "T_K") o.T_K = v; else if (c === "t_C") o.T_K = v + 273.15; else if (c === "T_F") o.T_K = (v - 32) / 1.8 + 273.15;
    else if (c === "P_kPa") o.P_kPa = v;
    else if (unit === "g_per_100g_water") o.m[id] = 10 * v / componentRecord(id).MW;
    else if (unit === "weight_percent") w[id] = v / 100; else if (unit === "weight_fraction") w[id] = v;
    else if (i < set.columns.length - 1) o.m[c] = v;
    else o.value = v * (/mmHg/.test(c) ? MMHG : /psi/.test(c) ? PSI : /_atm/.test(c) ? ATM : /_bar/.test(c) ? 100 : 1);
  });
  const left = 1 - Object.values(w).reduce((a, b) => a + b, 0);
  for (const [id, v] of Object.entries(w)) o.m[id] = v / left / componentRecord(id).MW * 1000;
  return o;
}

/** Methanol in brine, on the method's liquid itself (the flash stops at 1 mol %): pressures of water and of methanol. */
function other(set) {
  const liq = ionLiquid(["water", "sodium-chloride", "methanol"], null, MODEL);
  return set.rows.map(([T, x, m, P, y]) => {
    const kg = (1 - x) * MW_WATER + x * componentRecord("methanol").MW / 1000, e = liq.evaluate(T, [1 - x, Math.max(m * kg, 1e-12), x]);
    const water = Math.exp(e.lnp[0]), own = Math.exp(e.lnp[2]);
    return { T_K: T, x, m, value: P, calculated: water + own, water: water / (P * (1 - y)) - 1, methanol: own / (P * y) - 1 };
  });
}

export function calculate(set) {
  if (set.what === "other") return other(set);
  return set.rows.map(row => {
    // the liquid alone: CaCl2 of 5.6 mol/kg at 0 degC was measured a little above its solubility
    const q = read(set, row), { sys, z } = solution(q.m, set.what === "p_total" ? [] : undefined), out = { ...q };
    try {
      if (set.what === "p_total") out.calculated = sys.bubbleP(z, q.T_K).P;
      else if (set.what === "cp") out.calculated = (sys.enthalpy("liquid", q.T_K + 0.5, 1000, z) - sys.enthalpy("liquid", q.T_K - 0.5, 1000, z));
      else if (set.what === "dp") { const p = solution({}); out.calculated = p.sys.bubbleP(p.z, q.T_K).P - sys.bubbleP(z, q.T_K).P; }
      else if (set.what === "boil_gas") { const b = sys.bubbleT(z, 101.325); out.T_calculated = b.T; out.calculated = b.y[1] * 101.325; }
      else if (set.what === "x_gas" || set.what === "m_gas_ratio") {   // the CO2 that dissolves under P
        const at = (m, P) => {
          const s = solution({ ...m, "carbon-dioxide": 1 }), r = s.sys.flash({ z: s.z.map((v, i) => (i === s.z.length - 1 ? 0.3 : v * 0.7 / (1 - s.z.at(-1)))), T: q.T_K, P });
          return r.phases.at(-1).composition;
        };
        if (set.what === "x_gas") out.calculated = at(q.m, q.P_kPa).at(-1);
        else { const b = at(q.m, 101.325), w = at({}, 101.325); out.calculated = (b.at(-1) / b[0]) / (w.at(-1) / w[0]); }
      } else if (set.what === "henry") {
        const s = solution({ ...q.m, [set.gas]: 1e-7 }), b = s.sys.bubbleP(s.z, q.T_K);
        out.calculated = b.y.at(-1) * b.P / (s.z.at(-1) / s.z[0]);
      }
    } catch (e) { if (!e.code) throw e; out.refused = `${e.code}: ${e.message}`; }
    return out;
  });
}
/** Average and largest deviation in per cent of the points that were calculated. */
export function deviation(points) {
  const d = points.filter(p => p.calculated !== undefined).map(p => 100 * (p.calculated / p.value - 1));
  return { n: d.length, average: d.reduce((a, v) => a + Math.abs(v), 0) / d.length, largest: d.reduce((a, v) => (Math.abs(v) > Math.abs(a) ? v : a), 0), mean: d.reduce((a, v) => a + v, 0) / d.length };
}
