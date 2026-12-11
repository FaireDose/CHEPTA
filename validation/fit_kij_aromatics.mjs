#!/usr/bin/env node
/**
 * Peng-Robinson and SRK k_ij of hydrogen and methane with benzene and toluene, fitted to open gas-solubility data
 * (finding T3-2 of CHEPTA-Lab, widened by the maintainer on 2026-12-09; docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md).
 * Lab's range of interest: about 300-950 K at high pressure (hydrotreating and hydrodealkylation-type flashes).
 *
 * Data (validation/data/eos/):
 *   - the NIST TRC ThermoML Archive, read by validation/python/hp_gas_solubility.py (thermoml_<gas>_<solvent>_<doi>.json);
 *   - IUPAC Solubility Data Series Vol. 5/6 (open at iupac.github.io), transcribed from the page images
 *     (sds56_<gas>_<solvent>_<author><year>.json);
 *   - the two hydrogen + toluene files fitted since pull request #13 (Tsuji et al. 2005, Aslam et al. 2016), in their own
 *     format (LEGACY below), read here as articles of the same kind.
 * Not fitted, kept as independent checks: the evaluated solubilities at a hydrogen partial pressure of 101.325 kPa
 * (iupac_eval_hydrogen_<solvent>_101kPa.json), smoothed values of an evaluation, not measurements.
 *
 * The fit is that of validation/fit_kij_high_pressure.mjs (its functions are imported): one constant k_ij per pair and
 * model, minimizing the sum of squared ln(P_calc / P_exp) of the bubble points at the measured T and liquid x, each
 * article the same total weight, a point without a bubble pressure counting as a residual of 1; then k_ij = a + b / T
 * on the same points and weights. The window is wider than that script's (400 K, 20 MPa, set for the methanol loop):
 * WINDOW below, the range of the aromatic data up to 30 MPa. A set is kept within GATE (5 % AAD in P, a bubble
 * pressure at every point), as for the other high-pressure fits; the temperature-dependent form is kept only where it
 * lowers the AAD in P by more than a third against the constant one (the data then show a temperature trend that a
 * constant cannot follow).
 *
 * Each k_ij is also compared, on the same data, with the set CHEPTA has now (ChemSep's, or the PR fit of #13).
 *
 * Usage: node validation/fit_kij_aromatics.mjs [--write] [--only gas+solvent]
 *   --write: validation/data/eos/aromatics_fits.json (entries merged into src/data/kij.json by
 *            python validation/python/eos_fit_kij.py --merge-only --write)
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { system } from "../src/index.js";
import { GATE } from "./fit_kij_literature.mjs";
import { articles, lnP, atTP, minimize } from "./fit_kij_high_pressure.mjs";

const ROOT = new URL("../", import.meta.url);
const DIR = new URL("validation/data/eos/", ROOT);
const read = f => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));

/** The fit window: every aromatic set of the search up to 30 MPa (points above it: Thompson and Edmister's 41-69 MPa). */
export const WINDOW = { T_K: 600, P_kPa: 30000 };

export const PAIRS = [["hydrogen", "benzene"], ["hydrogen", "toluene"], ["methane", "benzene"], ["methane", "toluene"],
  // for future projects (the maintainer, 2026-12-11): the only open data are cryogenic (Hu et al. 2014, 100-121 K), so the set is valid there only
  ["hydrogen", "methane"]];

const T3_2 = "the maintainer, 2026-12-11 (docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md)";

/** Sets chosen where the sets of a pair disagree. Hydrogen + toluene near 300 K: Tsuji et al. (2005; own k_ij about 0.30) against
 *  Aslam et al. (2016) and Yin and Tan (2006; 0.43-0.44). The maintainer's criterion (2026-12-11): take the paper with more
 *  reputation and citations. OpenAlex, read 2026-12-11: Aslam et al. 87 citations (J. Chem. Eng. Data), Tsuji et al. 71 (Fluid
 *  Phase Equilib.), Yin and Tan 50 (Fluid Phase Equilib.). Aslam et al. is fitted with the high-temperature sets; Tsuji et al. is left
 *  out; Yin and Tan, which agrees with Aslam et al., is kept as an independent check (not fitted). */
export const CHOICE = {
  "hydrogen+toluene": {
    left_out: { "tsuji2005_hydrogen_toluene.json": `disagrees with Aslam et al. (2016) at 303 K by about 13 % in P; the more cited paper is chosen, by the decision of ${T3_2}` },
    checks: { "thermoml_hydrogen_toluene_10-1016-j-fluid-2006-01-013.json": "not fitted: the third set near 300 K, kept to test the choice" },
  },
};

/** The form the maintainer asked for, whatever T_FORM_GAIN gives. */
const FORM = { "hydrogen+toluene": "a + b / T" };

/** Pairs written outside GATE with a quality_warning and a "fit-quality" known issue (src/data/known-issues.json), as
 *  validation/fit_kij_high_pressure.mjs does for the CO2 pairs. */
export const WARNED = { "hydrogen+toluene": T3_2 };

/** Sets within GATE that are not written until the maintainer decides, with the reason (kept in the results). */
export const HELD = {
  // SRK hydrogen + benzene was held here (its k_ij reaches 0.75 at 533 K, above the test's limit of 0.6) until the maintainer
  // gave hydrogen helium's exception, at 0.8 (2026-12-11)
  "SRK hydrogen+toluene": "k_ij = a + b / T reaches 0.89 at 575 K, above the limit of 0.8 the maintainer gave hydrogen on 2026-12-11 (test/eos.test.js); "
    + "Saajanlehto et al.'s data alone need 1.0 with SRK at 501-575 K. Writing it needs a wider limit: the maintainer's decision "
    + "(docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md)",
};

/** The search range of a constant k_ij (that script's -0.5 to 0.5 is too narrow for hydrogen above 450 K). */
const K_BOUNDS = [-0.5, 1.5];

/** The temperature-dependent form is written where it lowers the AAD in P by more than this fraction. */
const T_FORM_GAIN = 1 / 3;

/** Hydrogen + toluene files of pull request #13, in their own format: the same states as the ThermoML records. */
const LEGACY = {
  "hydrogen+toluene": [
    { file: "tsuji2005_hydrogen_toluene.json", cite: "Tsuji et al. (2005)", rows: d => d.rows.map(([x, P]) => ({ T: d.conditions.T_K, P, p1: null, x, y: null })) },
    { file: "aslam2016_hydrogen_toluene.json", cite: "Aslam et al. (2016)", rows: d => d.rows.map(([T, P, x]) => ({ T, P, p1: null, x, y: null })) },
  ],
};

/** Short citations where the one made from the citation string is wrong (a single author, two authors). */
const CITE = {
  "sds56_hydrogen_benzene_connolly1962.json": "Connolly (1962)",
  "sds56_hydrogen_benzene_thompson1965.json": "Thompson and Edmister (1965)",
  "thermoml_hydrogen_toluene_10-1016-j-fluid-2006-01-013.json": "Yin and Tan (2006)",
};

export function allArticles(gas, solv) {
  return [...articles(gas, solv).map(a => ({ ...a, cite: CITE[a.file] ?? a.cite })), ...(LEGACY[`${gas}+${solv}`] ?? []).map(l => ({ file: l.file, cite: l.cite, rows: l.rows(read(l.file)) }))];
}

/** The evaluated 101.325 kPa solubilities of a pair (checks), as rows of the same kind. */
export function checks(gas, solv) {
  return readdirSync(DIR).filter(f => f === `iupac_eval_${gas}_${solv}_101kPa.json`).map(file => {
    const d = read(file), c = Object.fromEntries(d.columns.map((k, n) => [k, n]));
    return { file, cite: "IUPAC SDS 5/6 evaluation", rows: d.rows.map(r => ({ T: r[c.T_K], P: r[c.P_kPa], p1: r[c.p_1_kPa], x: r[c.x_1], y: r[c.y_1] })) };
  });
}

const inWindow = r => r.T <= WINDOW.T_K && (r.P ?? r.p1) <= WINDOW.P_kPa;
const fitted = r => r.x != null && r.x > 0 && r.x < 1 && inWindow(r);

const SYS = new Map();
const sys = (pair, model, k) => {
  const key = `${pair}|${model}|${k.toFixed(6)}`;
  if (!SYS.has(key)) { if (SYS.size > 4000) SYS.clear(); SYS.set(key, system({ components: pair, model, kij: [[0, k], [k, 0]] })); }
  return SYS.get(key);
};
const kAt = (k, T) => (typeof k === "function" ? k(T) : k);
const mean = a => (a.length ? a.reduce((p, v) => p + v, 0) / a.length : null);
const maxAbs = a => (a.length ? Math.max(...a.map(Math.abs)) : null);
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const r4 = v => (v == null ? null : Math.round(v * 1e4) / 1e4);

/** Errors at k (a number or a function of T) of the rows in the window: per article and pooled. */
export function errors(pair, model, k, arts, { all = false } = {}) {
  const per = arts.map(a => {
    const dP = [], dx = [], dy = [];
    let noBubble = 0, noState = 0;
    for (const r of a.rows.filter(r => all || inWindow(r))) {
      const s = sys(pair, model, kAt(k, r.T));
      const hasX = r.x != null && r.x > 0 && r.x < 1;
      if (hasX) { const v = lnP(s, r); if (v == null) noBubble++; else dP.push(100 * (Math.exp(v) - 1)); }
      const st = atTP(s, r, r.x ?? 0.01);
      if (!st) { noState++; continue; }
      if (hasX) dx.push(100 * (st.x / r.x - 1));
      if (r.y != null) dy.push(st.y - r.y);
    }
    const Ts = a.rows.filter(r => all || inWindow(r)).map(r => r.T);
    return { file: a.file, cite: a.cite, points: a.rows.filter(r => r.x != null && (all || inWindow(r))).length, T_K: Ts.length ? [Math.min(...Ts), Math.max(...Ts)] : null, dP, dx, dy, noBubble, noState };
  });
  const sum = list => ({
    P_pct: { aad: r1(mean(list.flatMap(p => p.dP).map(Math.abs))), bias: r1(mean(list.flatMap(p => p.dP))), max: r1(maxAbs(list.flatMap(p => p.dP))) },
    x_pct: { aad: r1(mean(list.flatMap(p => p.dx).map(Math.abs))), bias: r1(mean(list.flatMap(p => p.dx))), max: r1(maxAbs(list.flatMap(p => p.dx))) },
    y: list.some(p => p.dy.length) ? { aad: r4(mean(list.flatMap(p => p.dy).map(Math.abs))), max: r4(maxAbs(list.flatMap(p => p.dy))), points: list.flatMap(p => p.dy).length } : null,
    no_bubble_pressure: list.reduce((a, p) => a + p.noBubble, 0), no_two_phase_state: list.reduce((a, p) => a + p.noState, 0),
  });
  return { pooled: sum(per), articles: per.map(p => ({ file: p.file, cite: p.cite, points: p.points, T_K: p.T_K, ...sum([p]) })) };
}

/** Nelder-Mead on [a, b] of k = a + b / T. */
function fitAB(obj, start) {
  let S = [start, [start[0] + 0.05, start[1]], [start[0], start[1] + 20]], F = S.map(obj);
  for (let it = 0; it < 200; it++) {
    const o = [0, 1, 2].sort((i, j) => F[i] - F[j]); S = o.map(i => S[i]); F = o.map(i => F[i]);
    if (Math.abs(F[2] - F[0]) < 1e-11) break;
    const c = [(S[0][0] + S[1][0]) / 2, (S[0][1] + S[1][1]) / 2];
    const at = t => [c[0] + t * (S[2][0] - c[0]), c[1] + t * (S[2][1] - c[1])];
    const r = at(-1), fr = obj(r);
    if (fr < F[0]) { const e = at(-2), fe = obj(e); [S[2], F[2]] = fe < fr ? [e, fe] : [r, fr]; }
    else if (fr < F[1]) { S[2] = r; F[2] = fr; }
    else {
      const k = at(0.5), fk = obj(k);
      if (fk < F[2]) { S[2] = k; F[2] = fk; }
      else for (const i of [1, 2]) { S[i] = [(S[0][0] + S[i][0]) / 2, (S[0][1] + S[i][1]) / 2]; F[i] = obj(S[i]); }
    }
  }
  return [Math.round(S[0][0] * 1e4) / 1e4, Math.round(S[0][1] * 100) / 100];
}

/** The set CHEPTA had before this script's fit, for the pair and model (default), with its tier: once a fit of this script
 *  is merged into src/data/kij.json, the set it replaced (or k_ij = 0 where there was none). */
function current(pair, model) {
  const kij = JSON.parse(readFileSync(new URL("src/data/kij.json", ROOT), "utf8"));
  const p = kij.pairs.find(e => e.model === model && new Set([e.i, e.j]).has(pair[0]) && new Set([e.i, e.j]).has(pair[1]));
  if (p && p.source?.fit?.startsWith("Fitted for CHEPTA with validation/fit_kij_aromatics.mjs")) {
    if (!p.replaced) return { kij: 0, tier: "none", label: "k_ij = 0 (no set)" };
    return { kij: p.replaced.kij, kij_b_K: p.replaced.kij_b_K ?? 0, tier: p.replaced.tier, set: p.replaced.set ?? null, label: `${p.replaced.kij} (${p.replaced.tier})`, chemsep: p.replaced.tier === "databank" ? p.replaced.kij : null };
  }
  if (!p) return { kij: 0, tier: "none", label: "k_ij = 0 (no set)" };
  const chemsep = p.tier === "databank" ? p : p.replaced?.tier === "databank" ? p.replaced : null;
  return { kij: p.kij, kij_b_K: p.kij_b_K ?? 0, tier: p.tier, set: p.set ?? null, label: `${p.kij}${p.kij_b_K ? ` + ${p.kij_b_K} K / T` : ""} (${p.tier})`, chemsep: chemsep ? chemsep.kij : null };
}

export function fitPair(pair) {
  const choice = CHOICE[pair.join("+")] ?? { left_out: {}, checks: {} };
  const all0 = allArticles(...pair);
  const arts = all0.filter(a => !choice.left_out[a.file] && !choice.checks[a.file]);
  const aside = all0.filter(a => choice.left_out[a.file] || choice.checks[a.file]);
  const chk = [...checks(...pair), ...aside.filter(a => choice.checks[a.file])];
  const used = arts.filter(a => a.rows.some(fitted));
  const pts = used.flatMap(a => a.rows.filter(fitted).map(r => ({ ...r, w: 1 / a.rows.filter(fitted).length })));
  const all = pts.map(p => ({ T: p.T, P: p.P ?? p.p1 }));
  const range = { T_K: [Math.min(...all.map(p => p.T)), Math.max(...all.map(p => p.T))], P_kPa: [Math.min(...all.map(p => p.P)), Math.max(...all.map(p => p.P))] };
  const outside = arts.flatMap(a => a.rows.filter(r => r.x != null && r.x > 0 && r.x < 1 && !inWindow(r)).map(r => ({ file: a.file, T: r.T, P: r.P })));
  const out = [];
  for (const model of ["PR", "SRK"]) {
    const obj = kf => pts.reduce((acc, p) => { const v = lnP(sys(pair, model, kAt(kf, p.T)), p); return acc + p.w * (v == null ? 1 : v * v); }, 0);
    const k = minimize(k => obj(k), ...K_BOUNDS);
    const own = used.map(a => {
      const p = a.rows.filter(fitted);
      const ka = minimize(kk => p.reduce((acc, r) => { const v = lnP(sys(pair, model, kk), r); return acc + (v == null ? 1 : v * v); }, 0), ...K_BOUNDS);
      return { file: a.file, cite: a.cite, kij: ka, T_K: [Math.min(...p.map(r => r.T)), Math.max(...p.map(r => r.T))], points: p.length };
    });
    const [a, b] = fitAB(([a, b]) => obj(T => a + b / T), [k, 0]);
    const eC = errors(pair, model, k, used), eT = errors(pair, model, T => a + b / T, used);
    const cur = current(pair, model);
    const eCur = errors(pair, model, T => cur.kij + (cur.kij_b_K ?? 0) / T, used);
    const eZero = errors(pair, model, 0, used);
    const okC = eC.pooled.no_bubble_pressure === 0 && eC.pooled.P_pct.aad <= GATE.P_pct;
    const okT = eT.pooled.no_bubble_pressure === 0 && eT.pooled.P_pct.aad <= GATE.P_pct;
    const forced = FORM[pair.join("+")];
    const useT = forced ? forced === "a + b / T" : okT && eT.pooled.P_pct.aad < (1 - T_FORM_GAIN) * eC.pooled.P_pct.aad;
    const chkC = chk.length ? errors(pair, model, useT ? T => a + b / T : k, chk, { all: true }).pooled : null;
    const chkCur = chk.length ? errors(pair, model, T => cur.kij + (cur.kij_b_K ?? 0) / T, chk, { all: true }).pooled : null;
    const res = { model, pair, range, points: pts.length, articles: used.length, outside_window: outside.length,
      constant: { kij: k, ok: okC, errors: eC }, temperature: { a, b_K: b, ok: okT, errors: eT.pooled, articles: eT.articles.map(({ file, P_pct, x_pct }) => ({ file, P_pct, x_pct })) },
      chosen: forced ?? (useT ? "a + b / T" : okC ? "constant" : okT ? "a + b / T" : "none"),
      own_kij: own, current: { ...cur, errors: eCur.pooled, articles: eCur.articles.map(({ file, P_pct, x_pct }) => ({ file, P_pct, x_pct })) }, k_zero: eZero.pooled,
      checks: chk.length ? { files: chk.map(c => c.file), fitted: chkC, current: chkCur } : null };
    if (res.chosen === "a + b / T" && !useT) res.chosen_reason = "the constant k_ij misses GATE";
    if (forced) res.chosen_reason = `the form asked by ${T3_2}`;
    const okChosen = res.chosen === "a + b / T" ? okT : res.chosen === "constant" ? okC : false;
    if (forced && !okChosen) {
      if (WARNED[pair.join("+")]) res.warned = WARNED[pair.join("+")]; else res.chosen = "none";
    }
    if (Object.keys(choice.left_out).length || Object.keys(choice.checks).length) {
      const kf = res.chosen === "a + b / T" ? T => a + b / T : k;
      res.left_out = aside.filter(x => choice.left_out[x.file]).map(x => ({ file: x.file, reason: choice.left_out[x.file], ...errors(pair, model, kf, [x]).pooled }));
      res.independent = aside.filter(x => choice.checks[x.file]).map(x => ({ file: x.file, reason: choice.checks[x.file], ...errors(pair, model, kf, [x]).pooled }));
      for (const x of [...res.left_out, ...res.independent]) console.log(`   ${x.file} (${choice.left_out[x.file] ? "left out" : "check"}): at the chosen set P AAD ${x.P_pct.aad} % (bias ${x.P_pct.bias})`);
    }
    const held = HELD[`${model} ${pair.join("+")}`];
    if (held && res.chosen !== "none") Object.assign(res, { held, held_set: res.chosen, chosen: "none" });
    out.push(res);
    const q = eC.pooled, qt = eT.pooled;
    console.log(`${model} ${pair.join("-")}: ${pts.length} points of ${used.length} articles, T ${range.T_K.join("-")} K, P ${range.P_kPa.join("-")} kPa (${outside.length} outside the window)`);
    console.log(`   constant k_ij = ${k.toFixed(4)}: P AAD ${q.P_pct.aad} % (bias ${q.P_pct.bias}, max ${q.P_pct.max}), x AAD ${q.x_pct.aad} %${q.y ? `, y AAD ${q.y.aad}` : ""}${q.no_bubble_pressure ? `, ${q.no_bubble_pressure} without a bubble pressure` : ""}${okC ? "" : "  outside GATE"}`);
    console.log(`   k_ij = ${a} + ${b} K / T (${[300, 400, 500, 575].map(T => `${T} K: ${(a + b / T).toFixed(3)}`).join(", ")}): P AAD ${qt.P_pct.aad} % (max ${qt.P_pct.max}), x AAD ${qt.x_pct.aad} %${qt.no_bubble_pressure ? `, ${qt.no_bubble_pressure} without a bubble pressure` : ""}${okT ? "" : "  outside GATE"}`);
    console.log(`   now ${cur.label}: P AAD ${eCur.pooled.P_pct.aad} % (bias ${eCur.pooled.P_pct.bias}, max ${eCur.pooled.P_pct.max}), x AAD ${eCur.pooled.x_pct.aad} %${eCur.pooled.no_bubble_pressure ? `, ${eCur.pooled.no_bubble_pressure} without a bubble pressure` : ""};  k_ij = 0: P AAD ${eZero.pooled.P_pct.aad} %`);
    for (const o of own) console.log(`   own k_ij ${o.kij.toFixed(3)}  T ${o.T_K.join("-")} K  ${o.points} pts  ${o.file}`);
    for (const [n, ar] of eC.articles.entries()) console.log(`   ${ar.file}: constant P AAD ${ar.P_pct.aad} % (bias ${ar.P_pct.bias}); a + b / T: ${eT.articles[n].P_pct.aad} % (bias ${eT.articles[n].P_pct.bias}); now: ${eCur.articles[n].P_pct.aad} % (bias ${eCur.articles[n].P_pct.bias})`);
    if (chkC) console.log(`   check (not fitted) ${chk.map(c => c.file)}: chosen set x AAD ${chkC.x_pct.aad} % (bias ${chkC.x_pct.bias}); now: x AAD ${chkCur.x_pct.aad} % (bias ${chkCur.x_pct.bias})`);
    console.log(`   chosen: ${res.chosen}${res.held ? ` (held: ${res.held_set} not written until the maintainer decides)` : ""}${res.warned ? " (outside GATE, written with a fit-quality warning)" : ""}`);
  }
  return out;
}

function entry(r) {
  const [i, j] = r.pair, T = r.chosen === "a + b / T";
  const q = T ? r.temperature.errors : r.constant.errors.pooled;
  const files = r.constant.errors.articles.filter(a => a.points).map(a => `validation/data/eos/${a.file}`);
  const cites = [...new Set(r.constant.errors.articles.filter(a => a.points).map(a => a.cite))].join(", ");
  return {
    model: r.model, i, j, kij: T ? r.temperature.a : r.constant.kij, ...(T ? { kij_b_K: r.temperature.b_K } : {}), tier: "fitted",
    source: {
      fit: `Fitted for CHEPTA with validation/fit_kij_aromatics.mjs${T ? ` (k_ij = a + b / T, a = ${r.temperature.a}, b = ${r.temperature.b_K} K; constant k_ij ${r.constant.kij}: AAD ${r.constant.errors.pooled.P_pct.aad} % in P)` : ""} to the ${r.points} bubble pressures of ${r.articles} articles (${cites}; each article the same total weight), `
        + `${r.range.T_K[0]}-${r.range.T_K[1]} K, ${r.range.P_kPa[0]}-${r.range.P_kPa[1]} kPa: AAD ${q.P_pct.aad} % in P (max ${q.P_pct.max} %), `
        + `gas solubility at the measured T and P AAD ${q.x_pct.aad} % (max ${q.x_pct.max} %)${q.y ? `, ${q.y.aad} in y (max ${q.y.max}, ${q.y.points} points)` : ""}`,
      data: files,
      conditions: `T = ${r.range.T_K[0]}-${r.range.T_K[1]} K, P = ${r.range.P_kPa[0]}-${r.range.P_kPa[1]} kPa`,
      T_range_K: r.range.T_K,
      ...(r.left_out?.length ? { left_out: r.left_out.map(x => `${x.file}: ${x.reason} (at this set: AAD ${x.P_pct.aad} % in P, bias ${x.P_pct.bias} %)`) } : {}),
      ...(r.independent?.length ? { independent_check: r.independent.map(x => `${x.file}: AAD ${x.P_pct.aad} % in P, bias ${x.P_pct.bias} %`) } : {}),
      ...(r.pair.join("+") === "hydrogen+methane" ? { note: "Fitted to cryogenic vapour-liquid data only (100-121 K): valid at cryogenic temperatures only. Above about 191 K both gases are supercritical; there the engine warns that the set is used outside its range." } : {}),
    },
    ...(r.warned ? { quality_warning: `${warnText(r)}; written outside the gate of ${GATE.P_pct} % by the decision of ${r.warned}` } : {}),
  };
}

const chosenErr = r => (r.chosen === "a + b / T" ? r.temperature.errors : r.constant.errors.pooled);
const warnText = r => `AAD ${chosenErr(r).P_pct.aad} % in P (limit ${GATE.P_pct} %), ${chosenErr(r).x_pct.aad} % in the gas solubility`;

function main() {
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
  const res = PAIRS.filter(p => !only || p.join("+") === only).flatMap(fitPair);
  if (!process.argv.includes("--write")) return;
  // the "fit-quality" known issues of this script's pairs written outside the gate (WARNED), replaced on every run
  if (!only) {
    const KI = new URL("src/data/known-issues.json", ROOT);
    const known = JSON.parse(readFileSync(KI, "utf8"));
    const mine = x => x.kind === "fit-quality" && ["PR", "SRK"].includes(x.model) && PAIRS.some(p => p.join() === x.components.join());
    known.issues = known.issues.filter(x => !mine(x)).concat(res.filter(r => r.warned && r.chosen !== "none").map(r => ({
      components: r.pair, model: r.model, kind: "fit-quality",
      message: `This ${r.model} k_ij (${r.chosen === "a + b / T" ? `${r.temperature.a} + ${r.temperature.b_K} K / T` : r.constant.kij}) is fitted to open data but follows them less closely than the other fitted sets: `
        + `${warnText(r)}, max ${chosenErr(r).P_pct.max} % in P, on ${r.points} points of ${r.articles} articles at ${r.range.T_K[0]}-${r.range.T_K[1]} K and ${r.range.P_kPa[0]}-${r.range.P_kPa[1]} kPa. `
        + (r.left_out?.length ? `Near 300 K the open sets disagree by about 13 % in P; the more cited one was fitted (${r.left_out.map(x => `left out: ${x.file}, ${x.P_pct.bias} % at this set`).join("; ")}). ` : "")
        + "Use with care.",
      reference: r.constant.errors.articles.filter(a => a.points).map(a => `validation/data/eos/${a.file}`).join(", "),
    })));
    writeFileSync(KI, JSON.stringify(known, null, 2) + "\n");
  }
  writeFileSync(new URL("aromatics_fits.json", DIR), JSON.stringify({
    _about: "Written by validation/fit_kij_aromatics.mjs --write: the k_ij of hydrogen and methane with benzene and toluene kept within GATE (merged into src/data/kij.json "
      + "by validation/python/eos_fit_kij.py), and every fit with its errors, the set CHEPTA had before and k_ij = 0 on the same data. P_pct: bubble pressure at the measured "
      + "T and x, (calc / exp - 1) in %; x_pct: liquid mole fraction of the gas at the measured T and P, (calc / exp - 1) in %; y: vapour mole fraction of the gas, calc - exp.",
    gate: GATE, window: WINDOW, temperature_form_gain: T_FORM_GAIN,
    entries: res.filter(r => r.chosen !== "none").map(entry),
    results: res,
  }, null, 1) + "\n");
  console.log(`wrote validation/data/eos/aromatics_fits.json: ${res.filter(r => r.chosen !== "none").length} entries, ${res.filter(r => r.chosen === "none").length} not kept`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
