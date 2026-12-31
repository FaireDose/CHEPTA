/**
 * Random columns with ions (proposal 0035, step E9): absorbers, strippers and distillations of twelve kinds with random stages, flows, temperatures and strengths.
 *   node validation/ion_columns_random.mjs [seed] [count] [only]      twelve kinds in turn; `only`: the number of one column, shown with what was tried
 *   for s in 1 2 3 4; do node validation/ion_columns_random.mjs $s 60 & done; wait      the 240 columns of the decision file, about 20 s
 * Every column that converges is checked a second time: each stage is calculated again as an adiabatic flash of what enters it (src/equilibrium/ion-flash.js, another
 * algorithm that knows nothing of the column), and its temperature and flows are compared. Every column that does not converge is printed with its reason.
 */
import "../src/index.js";
import { ionKit, solveCascade } from "../src/units/columns/engine.js";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
const seed0 = Number(process.argv[2] ?? 1); let seed = seed0; const count = Number(process.argv[3] ?? 50), only = process.argv[4] ? Number(process.argv[4]) : null;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const U = (a, b) => a + (b - a) * rnd(), LU = (a, b) => Math.exp(U(Math.log(a), Math.log(b))), pick = a => a[Math.floor(rnd() * a.length)];
const W = 1000 / 18.015;
/** Twelve kinds; stage -1: the last stage without the reboiler, 0: a random one. */
const kinds = {
  hclabs: () => ({ comps: ["water", "HCl", "nitrogen"], N: 3 + Math.floor(U(0, 19)), feeds: [{ stage: 1, flow: { water: 100 }, T: U(278, 320) }, { stage: -1, flow: { HCl: LU(0.01, 12), nitrogen: LU(1, 60) }, T: U(285, 400) }] }),
  hclcaustic: () => { const m = LU(0.05, 5); return { comps: ["water", "NaOH", "HCl", "carbon-dioxide", "nitrogen"], N: 3 + Math.floor(U(0, 14)), feeds: [{ stage: 1, flow: { water: 100, NaOH: m / W * 100 }, T: U(283, 330) }, { stage: -1, flow: { HCl: m / W * 100 * U(0.1, 1.5), "carbon-dioxide": rnd() < 0.5 ? LU(0.01, 5) : 0, nitrogen: LU(5, 100), water: 0 }, T: U(290, 420) }] }; },
  co2caustic: () => { const m = LU(0.05, 4), b = pick(["NaOH", "KOH"]); return { comps: ["water", b, "carbon-dioxide", "nitrogen"], N: 3 + Math.floor(U(0, 14)), feeds: [{ stage: 1, flow: { water: 100, [b]: m / W * 100 }, T: U(283, 340) }, { stage: -1, flow: { "carbon-dioxide": m / W * 100 * U(0.05, 1.5), nitrogen: LU(3, 200), water: 0 }, T: U(290, 420) }] }; },
  co2soda: () => { const m = LU(0.05, 1.5); return { comps: ["water", "Na2CO3", "NaHCO3", "carbon-dioxide", "nitrogen"], N: 3 + Math.floor(U(0, 10)), feeds: [{ stage: 1, flow: { water: 100, Na2CO3: m / W * 100 }, T: U(293, 350) }, { stage: -1, flow: { "carbon-dioxide": m / W * 100 * U(0.1, 1.5), nitrogen: LU(1, 60) }, T: U(290, 400) }] }; },
  so2caustic: () => { const m = LU(0.005, 0.045); return { comps: ["water", "NaOH", "sulfur-dioxide", "carbon-dioxide", "nitrogen"], N: 3 + Math.floor(U(0, 8)), feeds: [{ stage: 1, flow: { water: 100, NaOH: m / W * 100 }, T: U(283, 330) }, { stage: -1, flow: { "sulfur-dioxide": m / W * 100 * U(0.1, 1.2), "carbon-dioxide": rnd() < 0.5 ? LU(0.01, 5) : 0, nitrogen: LU(3, 60) }, T: U(290, 400) }] }; },
  nh3strip: () => ({ comps: ["water", "ammonia"], N: 3 + Math.floor(U(0, 15)), feeds: [{ stage: 1, flow: { water: 100, ammonia: LU(0.01, 5) }, T: U(300, 368) }], ends: { condenser: "none", reboiler: "partial" }, specs: [pick([{ kind: "boilup_ratio", value: LU(0.02, 0.5) }, { kind: "bottoms_rate", value: U(70, 97) / 3.6 }, { kind: "reboiler_duty", value: LU(3e4, 6e5) }])] }),
  nh3steam: () => ({ comps: ["water", "ammonia", "NaOH", "carbon-dioxide"], N: 3 + Math.floor(U(0, 12)), feeds: [{ stage: 1, flow: { water: 100, ammonia: LU(0.01, 3), "carbon-dioxide": rnd() < 0.4 ? LU(0.005, 0.1) : 0, NaOH: rnd() < 0.5 ? LU(0.005, 0.5) : 0 }, T: U(330, 372) }, { stage: -1, flow: { water: LU(5, 40) }, T: 385 }] }),
  nh3acid: () => ({ comps: ["water", "ammonia", "H2SO4", "nitrogen", "oxygen"], N: 3 + Math.floor(U(0, 7)), feeds: [{ stage: 1, flow: { water: 100, H2SO4: LU(0.1, 4) }, T: U(283, 330) }, { stage: -1, flow: { ammonia: LU(0.05, 7), nitrogen: LU(5, 60), oxygen: LU(1, 15) }, T: U(290, 370) }] }),
  hno3dist: () => ({ comps: ["water", "nitric-acid"], N: 4 + Math.floor(U(0, 22)), feeds: [{ stage: 0, flow: { water: 85, "nitric-acid": LU(0.5, 25) }, T: U(300, 375) }], ends: { condenser: pick(["total", "total", "partial"]), reboiler: "partial" }, specs: [{ kind: "reflux_ratio", value: LU(0.1, 5) }, { kind: "distillate_rate", value: U(10, 65) / 3.6 }], P: pick([101.325, 101.325, 30]) }),
  hcldist: () => ({ comps: ["water", "HCl", "NaCl"], N: 4 + Math.floor(U(0, 16)), feeds: [{ stage: 0, flow: { water: 90, HCl: LU(0.1, 9), NaCl: rnd() < 0.3 ? LU(0.05, 3) : 0 }, T: U(300, 370) }], ends: { condenser: "total", reboiler: "partial" }, specs: [{ kind: "reflux_ratio", value: LU(0.1, 5) }, { kind: "distillate_rate", value: U(5, 55) / 3.6 }] }),
  hcldesorb: () => ({ comps: ["water", "HCl"], N: 3 + Math.floor(U(0, 8)), feeds: [{ stage: 1, flow: { water: 80, HCl: U(11, 21) }, T: U(290, 330) }], ends: { condenser: "none", reboiler: "partial" }, specs: [{ kind: "boilup_ratio", value: LU(0.05, 0.6) }] }),
  sour: () => ({ comps: ["water", "NaHCO3", "Na2CO3", "carbon-dioxide"], N: 3 + Math.floor(U(0, 8)), feeds: [{ stage: 1, flow: { water: 100, NaHCO3: LU(0.05, 2), Na2CO3: rnd() < 0.5 ? LU(0.05, 1.5) : 0 }, T: U(300, 368) }], ends: { condenser: "none", reboiler: "partial" }, specs: [{ kind: "boilup_ratio", value: LU(0.03, 0.4) }] }),
};
const worst = { T: [0], flow: [0], refused: 0, stages: 0, total: [0] }, sum = v => v.reduce((a, b) => a + b, 0), larger = (key, v, ...where) => { if (v > worst[key][0]) worst[key] = [v, ...where]; };
/** Each stage again as a flash; and the totals of the column. */
function check(sys, P, r, feeds, c, kind) {
  const S = r.stages, n = sys.n, out = [r.products.distillate.flows, r.products.bottoms.flows];
  const to = ionKit(sys).work.to, came = to(sys.ids.map((_, i) => sum(feeds.map(f => f.flows[i])))), left = to(sys.ids.map((_, i) => sum(out.map(o => o[i]))));   // NaHCO3 can leave as Na2CO3 and CO2
  came.forEach((a, i) => { if (a > 0) larger("total", Math.abs(left[i] / a - 1), c, kind); });
  S.forEach((s, j) => {
    if (s.stage === 1 && r.duties.condenser_W) return;   // the condenser is a bubble or dew point, not a flash
    const z = new Array(n).fill(0); let H = s.duty_W ?? 0;
    const add = (f, h) => { f.forEach((v, i) => { z[i] += v; }); H += h; };
    if (j > 0) add(S[j - 1].l, S[j - 1].L_mol_s * sys.enthalpy("liquid", S[j - 1].T_K, P, S[j - 1].x));
    if (j < S.length - 1) add(S[j + 1].v, S[j + 1].V_mol_s * sys.enthalpy("vapour", S[j + 1].T_K, P, S[j + 1].y));
    for (const f of feeds) if (f.stage === s.stage) add(f.flows, f.H_W);
    const F = sum(z); worst.stages += 1;
    let q;
    try { q = sys.flash({ z: z.map(v => (v < 1e-20 * F ? 0 : v / F)), P, H: H / F }); } catch (e) { if (!e.code) throw e; worst.refused += 1; if (only !== null || process.env.WHY) console.log(c, kind, s.stage, e.message.slice(0, 200)); return; }
    larger("T", Math.abs(q.T - s.T_K), c, kind, `stage ${s.stage}`); larger("flow", Math.abs(q.VF * F - s.V_mol_s) / F, c, kind, `stage ${s.stage}`);
  });
}
const names = Object.keys(kinds), tally = {}, times = [];
for (let c = 0; c < count; c++) {
  seed = (seed0 * 7919 + c * 104729 + 12345) % 4294967296; for (let k = 0; k < 5; k++) rnd();
  const kind = names[c % names.length], q = kinds[kind](), acid = /HCl|nitric|H2SO4/.test(q.comps.join()), model = rnd() < 0.5 || /hcldes|hno3|hcldist|hclabs/.test(kind) ? "ENRTL" : "PITZER";
  if (only !== null && c !== only) continue;
  const fmt = JSON.stringify({ model, N: q.N, P: q.P, specs: q.specs, ends: q.ends, feeds: q.feeds }, (k, v) => (typeof v === "number" ? +v.toPrecision(4) : v));
  const P = q.P ?? 101.325, t = performance.now();
  let r = null, e = null, sys, fs;
  try {
    sys = system({ components: q.comps, model, solids: [] });   // no crystals: the column does not calculate them either
    fs = q.feeds.map(f => { const stage = f.stage === -1 ? (q.ends?.reboiler === "partial" ? q.N - 1 : q.N) : f.stage === 0 ? 2 + Math.floor(rnd() * (q.N - 2)) : f.stage; let s; try { s = stream(sys, { flow_kmol_h: f.flow, T_K: f.T, P_kPa: P }); } catch (x) { x.feed = true; throw x; } return { stage, flows: s.flows.map(v => v / 3.6), H_W: s.H_kW * 1000, q: 1 - s.VF, T_K: s.T_K }; });
    r = solveCascade({ sys, P_kPa: P, stages: q.N, ends: q.ends ?? { condenser: "none", reboiler: "none" }, feeds: fs, specs: q.specs ?? [] });
  } catch (x) { if (!x.code) throw x; e = x; }
  const ms = performance.now() - t, how = r ? (r.solver.start.startsWith("Newton") ? "direct" : "start-up") : e.feed ? "feed" : "FAIL";
  if (r) check(sys, P, r, fs, c, kind);
  (tally[kind] ??= {})[how] = (tally[kind][how] ?? 0) + 1; times.push([ms, c, how, q.N]);
  if (how === "FAIL" || only !== null) console.log(c, kind, ms.toFixed(0) + " ms", fmt, "\n    ", (e?.message.replace(/Tried.*/, '') ?? JSON.stringify(r.solver.tried)).replace(/^.*?Tried: /, '').replace(/This does not show.*/, '').slice(0, 330));
}
console.log(tally); times.sort((a, b) => b[0] - a[0]); console.log("slowest", times.slice(0, 6).map(t => `${t[0].toFixed(0)}ms #${t[1]} ${t[2]} N${t[3]}`).join("; "), "median", times[times.length >> 1][0].toFixed(0));
console.log(`checked ${worst.stages} stages again by the flash (${worst.refused} refused by it): largest difference ${worst.T[0].toExponential(1)} K (${worst.T.slice(1).join(" ")}), vapour ${worst.flow[0].toExponential(1)} of the flow (${worst.flow.slice(1).join(" ")}); balance of a component ${worst.total[0].toExponential(1)} (${worst.total.slice(1).join(" ")})`);
