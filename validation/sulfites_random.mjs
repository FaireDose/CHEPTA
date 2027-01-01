/**
 * Random mixtures and columns with SO2, CO2, caustic, soda, sulfite and sulfate (decision 2026-12-31-06).
 *   node validation/sulfites_random.mjs [seed] [count] [flash|column]
 * A mixture that is calculated is found again from its enthalpy, its heat capacity must be sensible, and both ion models are compared. A column that is calculated has
 * every stage calculated again as a flash of what enters it (another algorithm). Whatever is refused is listed by its reason.
 */
import { system, stream, runFlowsheet } from "../src/index.js";
import { quietly } from "../src/util/ranges.js";
let seed = Number(process.argv[2] ?? 1) * 7919 + 13;
const count = Number(process.argv[3] ?? 60), what = process.argv[4] ?? "flash";
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }, U = (a, b) => a + (b - a) * rnd(), LU = (a, b) => Math.exp(U(Math.log(a), Math.log(b)));
for (let k = 0; k < 9; k++) rnd();
const why = new Map(), W = 1000 / 18.015268, stats = { done: 0, both: 0, cp: [99, 0], T: 0, VF: 0, dp: [], again: 0 };
const say = (m, e, c) => { const k = `${m} ${e.code}: ${e.message.replace(/-?\d+(\.\d+)?(e[-+]?\d+)?/g, "#").slice(0, 170)}`; if (!why.has(k)) why.set(k, []); why.get(k).push(c); if (!e.code) throw e; };
const comps = ["water", "sodium-hydroxide", "sulfur-dioxide", "sodium-carbonate", "carbon-dioxide", "sodium-sulfate", "sodium-sulfite", "sodium-bisulfite", "nitrogen"];
if (what === "flash") for (let c = 0; c < count; c++) {
  const on = p => (rnd() < p ? 1 : 0), m = { "sodium-hydroxide": on(0.6) * LU(0.02, 5), "sulfur-dioxide": LU(0.01, 5), "sodium-carbonate": on(0.4) * LU(0.02, 1.5), "carbon-dioxide": on(0.5) * LU(0.01, 1.5), "sodium-sulfate": on(0.4) * LU(0.05, 1.2), "sodium-sulfite": on(0.3) * LU(0.05, 1.5), "sodium-bisulfite": on(0.3) * LU(0.05, 4), nitrogen: on(0.6) * LU(0.5, 60) };
  if (m["sodium-carbonate"] && !m["carbon-dioxide"]) m["carbon-dioxide"] = 1e-3;   // SO2 drives CO2 out of soda: a feed has to name it
  const ids = comps.filter(i => i === "water" || m[i] > 0), n = ids.map(i => (i === "water" ? W : m[i])), F = n.reduce((a, b) => a + b, 0), z = n.map(v => v / F), T = U(278, 363), P = LU(30, 300), p = {};
  for (const model of ["PITZER", "ENRTL"]) {
    const sys = system({ components: ids, model });
    let r;
    try { r = quietly(() => sys.flash({ z, T, P })); } catch (e) { say(model, e, c); continue; }
    stats.done++;
    const L = r.phases.find(q => q.type === "liquid"), i = ids.indexOf("sulfur-dioxide"), V = r.phases.find(q => q.type === "vapour");
    if (V) p[model] = V.composition[i];
    try { const q = quietly(() => sys.flash({ z, P, H: r.H_J_mol })); stats.again++; if (Math.abs(q.T - T) > 1e-3) console.log("NOT FOUND AGAIN", c, model, T, q.T); stats.T = Math.max(stats.T, Math.abs(q.T - T)); stats.VF = Math.max(stats.VF, Math.abs(q.VF - r.VF)); } catch (e) { say(`${model} from the enthalpy,`, e, c); }
    if (L) try { const x = L.composition, M = x.reduce((a, v, k) => a + v * sys.MW[k], 0), cp = (sys.enthalpy("liquid", T + 1, P, x) - sys.enthalpy("liquid", T - 1, P, x)) / 2 / M; if (cp < stats.cp[0]) stats.cp[0] = cp; if (cp > stats.cp[1]) stats.cp[1] = cp; if (!(cp > 1.5)) console.log("HEAT CAPACITY", c, model, cp, T, JSON.stringify(m)); } catch (e) { say(`${model} heat capacity,`, e, c); }
  }
  if (p.PITZER > 1e-9 && p.ENRTL) { stats.both++; stats.dp.push(Math.abs(Math.log(p.ENRTL / p.PITZER))); }
} else for (let c = 0; c < count; c++) {
  const na = LU(0.05, 4), so2 = LU(0.02, 1.1) * na, model = rnd() < 0.5 ? "PITZER" : "ENRTL", N = 3 + Math.floor(U(0, 6)), gas = LU(3, 60), liq = { water: 100, "sodium-hydroxide": na * 100 / W * (rnd() < 0.7 ? 1 : 0.5) }, given = U(0, 0.8) * so2;
  if (rnd() < 0.6) liq["sulfur-dioxide"] = given * 100 / W; if (rnd() < 0.4) liq["sodium-sulfate"] = LU(0.05, 1) * 100 / W; if (rnd() < 0.3) liq["sodium-carbonate"] = LU(0.05, 0.8) * 100 / W;
  const g = { nitrogen: gas, water: gas * U(0.01, 0.12), "sulfur-dioxide": (so2 - (liq["sulfur-dioxide"] ? given : 0)) * 100 / W }; if (rnd() < 0.5) g["carbon-dioxide"] = gas * U(0.01, 0.12);
  if (liq["sodium-carbonate"]) g["carbon-dioxide"] ??= 1e-3 * gas;
  const ids = comps.filter(i => i in liq || i in g), TL = U(288, 335), TG = U(295, 400), P = 103;
  const doc = { components: ids, thermo: { model, vapour: "ideal", solids: [] }, blocks: [{ id: "L", type: "feed", spec: { flow_kmol_h: liq, T_K: TL, P_kPa: P } }, { id: "G", type: "feed", spec: { flow_kmol_h: g, T_K: TG, P_kPa: P } }, { id: "C", type: "column", spec: { configuration: "absorber", stages: N, feed_stage: [1, N], P_kPa: P } }, { id: "D", type: "product" }, { id: "B", type: "product" }],
    streams: [{ id: "1", from: "L.out", to: "C.in" }, { id: "2", from: "G.out", to: "C.in" }, { id: "3", from: "C.distillate", to: "D.in" }, { id: "4", from: "C.bottoms", to: "B.in" }] };
  let r;
  try { r = quietly(() => runFlowsheet(doc)); if (r.blocks.C.status === "error" || r.blocks.C.error) throw Object.assign(new Error(r.blocks.C.error?.message ?? r.blocks.C.message ?? "error"), { code: r.blocks.C.error?.code ?? "ERROR" }); } catch (e) { say(model, e, c); continue; }
  stats.done++;
  const sys = system({ components: ids, model, solids: [] }), S = r.blocks.C.profile, out = i => r.streams[3].flow_kmol_h[i] + r.streams[4].flow_kmol_h[i];
  for (const i of ["sulfur-dioxide", "nitrogen", "sodium-sulfate"]) if (ids.includes(i)) { const inn = (liq[i] ?? 0) + (g[i] ?? 0), off = Math.abs(out(i) / inn - 1); if (off > 1e-6) console.log("BALANCE", c, i, off); }
  S.forEach((s, j) => {
    const z = ids.map(() => 0); let H = 0; const add = (f, by, F, T) => { const x = Array.isArray(by) ? by : ids.map(i => by[i] ?? 0); x.forEach((v, i) => { z[i] += v * F; }); H += F * sys.enthalpy(f, T, P, x); };
    if (j) add("liquid", S[j - 1].x, S[j - 1].L_kmol_h, S[j - 1].T_K); else { const q = stream(sys, { flow_kmol_h: liq, T_K: TL, P_kPa: P }); q.flows.forEach((v, i) => { z[i] += v; }); H += sys.flash({ z: q.flows.map(v => v / q.flows.reduce((a, b) => a + b)), T: TL, P }).H_J_mol * q.flows.reduce((a, b) => a + b); }
    if (j < N - 1) add("vapour", S[j + 1].y, S[j + 1].V_kmol_h, S[j + 1].T_K); else { const q = ids.map(i => g[i] ?? 0), F = q.reduce((a, b) => a + b); q.forEach((v, i) => { z[i] += v; }); H += sys.flash({ z: q.map(v => v / F), T: TG, P }).H_J_mol * F; }
    const F = z.reduce((a, b) => a + b, 0);
    try { const q = quietly(() => sys.flash({ z: z.map(v => (v < 1e-20 * F ? 0 : v / F)), P, H: H / F })); stats.again++; const dT = Math.abs(q.T - s.T_K); if (dT > 0.05) console.log("STAGE", c, j + 1, dT); stats.T = Math.max(stats.T, dT); stats.VF = Math.max(stats.VF, Math.abs(q.VF * F - s.V_kmol_h) / F); } catch (e) { say(`${model} stage again,`, e, c); }
  });
}
const d = stats.dp.sort((a, b) => a - b), at = q => (d.length ? Math.expm1(d[Math.floor(q * (d.length - 1))]) * 100 : 0).toFixed(0);
console.log(JSON.stringify({ asked: what === "flash" ? 2 * count : count, ...stats, dp: `share of SO2 in the gas, electrolyte NRTL against Pitzer: half within ${at(0.5)} %, 95 of 100 within ${at(0.95)} %, all within ${at(1)} %` }));
for (const [k, v] of [...why].sort((a, b) => b[1].length - a[1].length)) console.log(String(v.length).padStart(4), k, "| e.g.", v.slice(0, 3).join(" "));
