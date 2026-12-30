// The rules for the viscosity of a liquid mixture that were tried and not taken (docs/decisions/2026-12-30-04-liquid-mixture-viscosity.md), on
// the measured values of validation/data/transport/liquid_viscosity.json, two components, CHEPTA's own pure liquids.   node validation/liquid_viscosity_rules.mjs
//  - Eyring with excess Gibbs energy, ln(mu V) = sum x_i ln(mu_i V_i) + s G^E/RT: Karunarathne, Oi, SIMS 60 (2019), eqs. (1)-(3), and with s = -1/2 on
//    the sum of logarithms; the activity model is the system's (NRTL, pairs without a set estimated) or Modified UNIFAC 2.0;
//  - AIOMFAC-VISC: Gervasi, Topping, Zuend, Atmos. Chem. Phys. 20 (2020) 2987 (CC BY 4.0), eqs. (1)-(9). Their equations with CHEPTA's groups (Modified UNIFAC 2.0),
//    not with the authors' own group numbers: their result is not judged by this;
//  - ASOG-VISCO: as written, with its numbers, in D. Majstorovic, PhD thesis, University of Belgrade (2016), eqs. (6.14)-(6.20), Tables 6.4 and 6.5, pp. 85-87
//    (https://phaidrabg.bg.ac.rs/open/o:15768). It has water only with CH2, OH and CO: here water with alcohols and glycols.
import { readFileSync } from "node:fs";
import { createSystem } from "../src/thermo/system.js";
import { points, words } from "./liquid_viscosity_fit.mjs";
const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const sum = (a, f = v => v) => a.reduce((s, v, i) => s + f(v, i), 0);
const tables = load("../src/data/mod-unifac-2.json"), comps = load("../src/data/components.json").components;
const systems = new Map();
const lnGamma = (p, model) => { const k = `${model} ${p.ids}`; if (!systems.has(k)) { let s = null; try { s = createSystem({ components: p.ids, model }); } catch { /* no groups */ } systems.set(k, s); } return systems.get(k)?.gammas(p.x, p.T).map(Math.log) ?? null; };
const GE = (p, model) => { const g = lnGamma(p, model); return g ? sum(p.x, (v, i) => v * g[i]) : NaN; };
const eyring = p => sum(p.x, (v, i) => v * Math.log(p.mu[i] * p.V[i])) - Math.log(sum(p.x, (v, i) => v * p.V[i]));

function aiomfac(p) {
  const groups = p.ids.map(id => comps[id].modUnifac?.groups); if (groups.some(g => !g)) return NaN;
  const ids = [...new Set(groups.flatMap(Object.keys))], sg = ids.map(k => tables.subgroups[k]), at = sg.map(s => tables.main.indexOf(s.main)), nu = groups.map(g => ids.map(k => g[k] ?? 0));
  const lnPsi = (m, k) => -(tables.a[at[m]][at[k]] + tables.b[at[m]][at[k]] * p.T) / p.T;
  const r = nu.map(v => sum(v, (n, k) => n * sg[k].R)), q = nu.map(v => sum(v, (n, k) => n * sg[k].Q)), rx = sum(p.x, (v, i) => v * r[i]), qx = sum(p.x, (v, i) => v * q[i]);
  const l = r.map((v, i) => 5 * (v - q[i]) - (v - 1)), lx = sum(p.x, (v, i) => v * l[i]);
  const inner = X => ids.map((_, k) => { const t = ids.map((_, m) => X[m] * sg[m].Q * Math.exp(lnPsi(m, k))), s = sum(t); return sum(t, (v, m) => v / s * lnPsi(m, k)); });
  const mix = inner(ids.map((_, k) => sum(p.x, (v, i) => v * nu[i][k])));
  return sum(p.x, (v, i) => {
    const own = inner(nu[i]), phi = v * r[i] / rx, gC = Math.exp(Math.log(r[i] / rx) + 5 * q[i] * Math.log(q[i] / qx * rx / r[i]) + l[i] - r[i] / rx * lx);
    return gC * v * Math.log(p.mu[i]) + phi * sum(nu[i], (n, k) => n * sg[k].Q / sg[k].R * sg[k].Q * ((q[i] - r[i]) / 2 - (1 - r[i]) / 10) * (mix[k] - own[k]));
  });
}

const M = [[0, -.357, -9.006], [14.146, 0, -13.11], [.0879, .204, 0]], N = [[0, 469.65, 2216.5], [-6137, 0, 2964.1], [528, 537.65, 0]];   // CH2, OH, H2O
const ASOG = { water: [0, 0, 1], methanol: [1, 1, 0], ethanol: [2, 1, 0], "1-propanol": [3, 1, 0], "2-propanol": [3, 1, 0], "2-butanol": [4, 1, 0], "ethylene-glycol": [2, 2, 0], "propylene-glycol": [3, 2, 0], "1-3-propanediol": [3, 2, 0], bdo: [4, 2, 0], glycerol: [3, 3, 0] };
function asog(p) {
  const nu = p.ids.map(id => ASOG[id]); if (nu.some(v => !v)) return NaN;
  const atoms = nu.map(v => sum(v)), ax = sum(p.x, (v, i) => v * atoms[i]), a = M.map((row, k) => row.map((m, j) => Math.exp(m + N[k][j] / p.T)));
  const lnG = v => { const s = sum(v), X = v.map(u => u / s), t = a.map(row => sum(row, (u, j) => u * X[j])); return t.map((u, k) => 1 - Math.log(u) - sum(X, (y, j) => y * a[j][k] / t[j])); };
  const mix = lnG([0, 1, 2].map(k => sum(p.x, (v, i) => v * nu[i][k])));
  const g = sum(p.x, (v, i) => { const own = lnG(nu[i]); return v * (Math.log(atoms[i] / ax) + 1 - atoms[i] / ax + sum(nu[i], (n, k) => n * (mix[k] - own[k]))); });
  return eyring(p) - g;
}
const RULES = { "Eyring + G^E, NRTL": p => eyring(p) + GE(p, "NRTL"), "Eyring - G^E, NRTL": p => eyring(p) - GE(p, "NRTL"), "logarithms - half G^E, NRTL": p => p.ln0 - GE(p, "NRTL") / 2, "logarithms - half G^E, Mod. UNIFAC 2.0": p => p.ln0 - GE(p, "MOD-UNIFAC-2") / 2,
  "equations of AIOMFAC-VISC": aiomfac, "ASOG-VISCO (water with alcohols and glycols)": asog, "logarithms, the same values as ASOG-VISCO": p => (Number.isFinite(asog(p)) ? p.ln0 : NaN) };
const two = points(load("data/transport/liquid_viscosity.json").sets).filter(p => p.ids.length === 2);
for (const wet of [true, false]) {
  console.log(wet ? "With water" : "Without water");
  const part = two.filter(p => p.ids.includes("water") === wet);
  for (const [name, f] of Object.entries(RULES)) { const d = part.map(p => f(p) - p.y).filter(Number.isFinite); if (d.length) console.log(`  ${name}: ${words(d)}`); }
}
