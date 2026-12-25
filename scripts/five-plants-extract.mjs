// The numbers of CHEPTA-Lab's five saved plants that sizing needs (docs/decisions/2026-12-25-11-five-plants-equipment.md):
//   node scripts/five-plants-extract.mjs --lab DIR   (a clone of https://github.com/FaireDose/CHEPTA-Lab)
// Reads saved results only, runs no plant. Adds densities (vapour: Peng-Robinson; liquid: the pure liquids' records, volumes adding up)
// and column diameters (trayHydraulics, Fair's flooding chart). Writes validation/data/cost/five-plants-lab.json.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { system } from "../src/system.js";
import { pure, R } from "../src/thermo/pure.js";
import { trayHydraulics } from "../src/units/columns/hydraulics.js";

const lab = process.argv[process.argv.indexOf("--lab") + 1];
const CASES = {
  methanol: ["cases/methanol-co2-campos-2022", "results-chepta-73ed65a/plant-pr-B4581"],
  "ethyl acetate": ["cases/ethyl-acetate-piotrowski-2021", "finishing-column/results-chepta-73ed65a/closed-cooled40-n10-bu1.3"],
  "butyl acetate": ["cases/butyl-acetate-al-rabiah-2022", "results-chepta-73ed65a/h03-plant-t101ratios-t102wrec0.999"],
  "ethylene glycol": ["cases/ethylene-glycol-shehata-2024", "chepta-abe544f/results-chepta-73ed65a/w01-plant-p03-nocap-r2"],
  "benzene (HDA)": ["cases/hda-almutaz-2026", "chepta-73ed65a/results/m06-mem5-R0.5-start"],
};
const read = f => JSON.parse(readFileSync(`${lab}/${f}`, "utf8"));
const r5 = x => (typeof x === "number" ? Number(x.toPrecision(6)) : x);
const deep = x => (Array.isArray(x) ? x.map(deep) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deep(v)])) : r5(x));

function density(ids, sys, kind, T, P_kPa, x) {
  const n = x.reduce((a, b) => a + b, 0), z = x.map(v => v / n);
  const M = z.reduce((a, v, i) => a + v * pure(ids[i]).MW, 0);
  if (kind === "vapour") return { M, rho: M / 1000 * P_kPa * 1000 / ((sys.phase("vapour", T, P_kPa, z).Z ?? 1) * R * T) };
  let v = 0, mass = 0, s = 0; const left = [];
  z.forEach((xi, i) => {   // a dissolved gas without a liquid density is left out
    if (!(xi > 1e-9)) return;
    const c = pure(ids[i]);
    try { const vi = c.MW / 1000 / c.property("liquidDensity", T); v += xi * vi; mass += xi * c.MW / 1000; s += xi * vi * Math.sqrt(c.property("surfaceTension", T)); } catch { left.push(ids[i]); }
  });
  return { M, rho: mass / v, sigma_N_m: (s / v) ** 2, ...(left.length ? { left_out: left } : {}) };
}

function streamRow(ids, sys, s) {
  const out = { T_K: s.T_K, P_kPa: s.P_kPa, F_kmol_h: s.F_kmol_h, kg_h: s.mass_kg_h };
  for (const p of s.phases ?? []) {
    if (!(p.F_kmol_h > 0)) continue;
    const kind = p.type === "vapour" ? "vapour" : "liquid", d = density(ids, sys, kind, s.T_K, s.P_kPa, p.composition);
    const kg = p.F_kmol_h * d.M, old = out[kind];
    out[kind] = old ? { kg_h: old.kg_h + kg, rho: (old.kg_h + kg) / (old.kg_h / old.rho + kg / d.rho) } : { kg_h: kg, rho: d.rho };
  }
  return out;
}

const result = { _about: "Taken from CHEPTA-Lab's saved results by scripts/five-plants-extract.mjs; densities and column diameters calculated there with CHEPTA's own sizing functions. T in K, P in kPa, duties in kW, rho in kg/m3.",
  lab_repository: "https://github.com/FaireDose/CHEPTA-Lab", lab_commit: execFileSync("git", ["-C", lab, "rev-parse", "HEAD"]).toString().trim(), plants: {} };

for (const [name, [dir, run]] of Object.entries(CASES)) {
  const out = read(`${dir}/${run}.output.json`), v = out.value, ids = v.components, sys = system({ components: ids, model: "PR" });
  const p = { file: `${dir}/${run}.output.json`, engine_commit: out.reproduction.engine_commit, components: ids, streams: {}, duties: {}, power: {}, exchangers: {}, columns: {}, pumps: {} };
  for (const [k, s] of Object.entries(v.streams)) if (s.F_kmol_h > 1e-6) p.streams[k] = streamRow(ids, sys, s);
  for (const e of Object.values(v.energy)) (e.kind === "work" ? p.power : p.duties)[e.block] = e.duty_kW;
  for (const [k, b] of Object.entries(v.blocks)) {
    if (b.type === "hx") p.exchangers[k] = { duty_kW: b.sizing.duty_kW, UA_kW_K: b.sizing.UA_kW_K, dT_mean_K: b.sizing.dT_mean_K };
    if (b.type === "pump") p.pumps[k] = { volume_m3_h: b.state.volume_m3_h, dP_kPa: b.state.dP_kPa, power_kW: b.state.power_kW };
    if (b.type !== "column") continue;
    const s = b.state, c = { stages: s.stages, condenser: s.condenser, condenser_kW: s.condenser_kW, reboiler_kW: s.reboiler_kW, T_top_K: s.T_distillate_K, T_bottom_K: s.T_bottoms_K, P_kPa: s.P_kPa, reflux_ratio: s.reflux_ratio ?? s.R };
    let d, reflux;
    if (s.mode !== "shortcut") {
      // as columnDiameter does, but a gas dissolved in the liquid (no liquid density of its own) is left out instead of refused
      d = trayHydraulics(b.profile.filter(t => t.name !== "condenser" && t.name !== "reboiler").map(t => {
        const liq = density(ids, sys, "liquid", t.T_K, t.P_kPa, ids.map(i => t.x[i] ?? 0)), vap = density(ids, sys, "vapour", t.T_K, t.P_kPa, ids.map(i => t.y[i] ?? 0));
        return { stage: t.stage, WL_kg_s: t.L_kmol_h * liq.M / 3600, WV_kg_s: t.V_kmol_h * vap.M / 3600, rhoL: liq.rho, rhoV: vap.rho, sigma_N_m: liq.sigma_N_m };
      }));
      const first = b.profile[0], last = b.profile[b.profile.length - 1];
      c.T_top_K ??= first.T_K; c.T_bottom_K ??= last.T_K;
      if (s.condenser !== "none") reflux = { kmol_h: first.L_kmol_h, x: ids.map(i => first.x[i] ?? 0), T: first.T_K };
      c.boilup_kmol_h = last.V_kmol_h;
    } else {  // the shortcut column: constant molar flows, its two ends
      const top = v.streams.dist, bot = v.streams["11"], L = s.R * s.D_kmol_h, V = L + s.D_kmol_h, Ls = V + s.B_kmol_h;
      const trays = [[top, s.P_top_kPa, L, V], [bot, s.P_bottom_kPa, Ls, V]].map(([st, P, l, g], i) => {
        const x = st.flows, liq = density(ids, sys, "liquid", st.T_K, P, x), vap = density(ids, sys, "vapour", st.T_K, P, x);
        return { stage: i + 1, WL_kg_s: l * liq.M / 3600, WV_kg_s: g * vap.M / 3600, rhoL: liq.rho, rhoV: vap.rho, sigma_N_m: liq.sigma_N_m };
      });
      d = trayHydraulics(trays); reflux = { kmol_h: L, x: top.flows, T: top.T_K }; c.boilup_kmol_h = V;
    }
    const g = d.stages.find(t => t.stage === d.basis.governing_stage);
    c.D_m = d.dimensions.D_m;
    c.governing_tray = { stage: g.stage, flow_parameter: g.flowParameter, u_flood_m_s: g.u_flood_m_s, vapour_m3_s: g.QV_m3_s, liquid_m3_s: g.QL_m3_s, rhoL: g.rhoL_kg_m3, rhoV: g.rhoV_kg_m3, sigma_N_m: g.sigma_N_m };
    if (reflux) { const q = density(ids, sys, "liquid", reflux.T, s.P_kPa, reflux.x); c.reflux_m3_h = reflux.kmol_h * q.M / q.rho; }
    p.columns[k] = c;
  }
  result.plants[name] = p;
}

// The methanol paper's own streams (Table S9 and S10, as transcribed by CHEPTA-Lab), for the check of the sizing method
{
  const s = read("cases/methanol-co2-campos-2022/streams.json"), ids = ["carbon-dioxide", "hydrogen", "carbon-monoxide", "methanol", "water", "nitrogen"], key = ["CO2", "H2", "CO", "CH3OH", "H2O", "N2"];
  const sys = system({ components: ids, model: "PR" }), paper = {}, vapour = ["3", "4", "5", "6", "7", "8", "9", "10", "12", "13", "14", "19", "33", "34", "35", "36-REC", "37", "46-AIR", "49-FLUE"], liquid = ["24", "28", "40", "42", "30-WATER", "31-MEOH"];
  for (const t of s.streams) {
    const x = key.map(k => t.mol_pct[k] ?? 0), row = { T_K: t.T_C + 273.15, P_kPa: 100 * t.P_bar, F_kmol_h: t.molar_kmol_h, kg_h: 1000 * t.mass_t_h, H_MJ_kmol: t.H_MJ_kmol };
    const kind = vapour.includes(t.stream) ? "vapour" : liquid.includes(t.stream) ? "liquid" : null;
    if (kind && x.reduce((a, b) => a + b, 0) > 90) row[kind] = { rho: density(ids, sys, kind, row.T_K, row.P_kPa, x).rho };
    paper[t.stream] = row;
  }
  result.methanol_paper_streams = { file: "cases/methanol-co2-campos-2022/streams.json", where: "Supplement Tables S9 and S10", streams: paper };
}
writeFileSync(new URL("../validation/data/cost/five-plants-lab.json", import.meta.url), JSON.stringify(deep(result), null, 1) + "\n");
