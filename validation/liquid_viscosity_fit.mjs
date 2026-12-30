// The viscosity of liquid mixtures: compares the rules on the measured values, fits the pairs and writes src/data/liquid-viscosity.json.
//   node validation/liquid_viscosity_fit.mjs            the comparison, the fits and the tests on values held back (about 20 s)
//   node validation/liquid_viscosity_fit.mjs --write    also writes the data file
// Data: validation/data/transport/liquid_viscosity.json. Equation: src/thermo/liquid-viscosity.js. For a given b the equation is linear in A, C
// and E: least squares, every article with the same weight (docs/DATA_RULES.md, section 3), large misses weighted down (Huber), b by search.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { pure } from "../src/thermo/pure.js";
import { viscosityExcess, generalRange } from "../src/thermo/liquid-viscosity.js";

const OUT = new URL("../src/data/liquid-viscosity.json", import.meta.url);
const sum = (a, f = v => v) => a.reduce((s, v, i) => s + f(v, i), 0);
const mean = a => sum(a) / a.length;
export const quantile = (a, q) => { const s = [...a].sort((p, r) => p - r); return s[Math.floor(q * (s.length - 1))]; };
/** Deviations in %, from ln(calculated / measured). */
export const spread = d => { const a = d.map(v => 100 * Math.abs(Math.expm1(v))); return { n: a.length, mean: mean(a), p95: quantile(a, 0.95), max: Math.max(...a) }; };
export const words = d => { const s = spread(d); return `n ${s.n}, mean ${s.mean.toFixed(1)} %, 95 of 100 within ${s.p95.toFixed(0)} %, worst ${s.max.toFixed(0)} %`; };
const group = (a, f) => { const m = new Map(); for (const v of a) { const k = f(v); if (!m.has(k)) m.set(k, []); m.get(k).push(v); } return m; };

/** Every stored value with the pure liquids' own: { ids, x, T, mu, V, ln0 (the sum of logarithms), y (ln measured), article }; components without records are left out. */
export function points(sets) {
  const cache = new Map(), at = (id, name, T) => { const k = `${id}|${name}|${T}`; if (!cache.has(k)) { let v = NaN; try { v = pure(id).property(name, T); } catch { /* no record, or above the critical temperature */ } cache.set(k, v); } return cache.get(k); };
  const out = [];
  for (const s of sets) {
    const MW = s.components.map(id => pure(id).MW);
    for (const row of s.rows) {
      const T = row[0], f = row.slice(1, -1); f.push(1 - sum(f));
      const n = sum(f, (v, i) => v / MW[i]), x = s.basis === "mass" ? f.map((v, i) => v / MW[i] / n) : f;
      if (x.some(v => v > 0.999 || v < 0) || !(row.at(-1) > 0)) continue;   // the archive has a few values of zero
      const mu = s.components.map(id => at(id, "liquidViscosity", T)), V = s.components.map((id, i) => MW[i] / at(id, "liquidDensity", T));
      if (![...mu, ...V].every(v => v > 0)) continue;
      out.push({ ids: s.components, x, T, mu, V, MW, ln0: sum(x, (v, i) => v * Math.log(mu[i])), y: Math.log(row.at(-1)), article: s.doi ?? s.source_id });
    }
  }
  return out;
}

const PRIOR = 0.03;   // the pull towards the general rule (water) or towards zero, so a coefficient the data do not fix stays small
function solve3(M, v) {   // symmetric 3 x 3, Gauss
  const a = M.map((r, i) => [...r, v[i]]);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const f = a[j][i] / a[i][i]; for (let k = i; k < 4; k++) a[j][k] -= f * a[i][k]; }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) x[i] = (a[i][3] - sum([0, 1, 2].filter(k => k > i), k => a[i][k] * x[k])) / a[i][i];
  return x;
}
/** Least squares of rows { f: [3 factors], g (1000/T - 1000/298.15), d (the excess), w } with A, C, E and b → [A, C, E, b]. */
function leastSquares(rows, prior, terms = 3) {
  const W = sum(rows, r => r.w), pull = PRIOR ** 2 / 100;
  const at = b => {
    let w = rows.map(r => r.w / W), p, loss;
    for (let round = 0, was = Infinity; round < 12; round++) {
      const M = [[pull, 0, 0], [0, pull, 0], [0, 0, terms > 2 ? pull : 1e9]], v = [pull * prior[0], pull * prior[1], terms > 2 ? pull * prior[2] : 0];
      rows.forEach((r, q) => { const e = Math.exp(b * r.g), f = r.f.map(a => a * e); for (let i = 0; i < 3; i++) { v[i] += w[q] * f[i] * r.d; for (let j = 0; j < 3; j++) M[i][j] += w[q] * f[i] * f[j]; } });
      p = solve3(M, v);
      const miss = rows.map(r => Math.abs(sum(r.f, (a, i) => a * p[i]) * Math.exp(b * r.g) - r.d));
      loss = sum(rows, (r, q) => r.w / W * (miss[q] < 0.05 ? miss[q] ** 2 : 0.1 * miss[q] - 0.0025));
      if (Math.abs(was - loss) < 1e-5 * loss) break;
      was = loss;
      w = rows.map((r, q) => r.w / W * Math.min(1, 0.05 / miss[q]));
    }
    return { p, loss: loss + pull * (b - prior[3]) ** 2 * 4 };
  };
  let lo = -1.5, hi = 4;
  for (let i = 0; i < 22; i++) { const a = lo + 0.382 * (hi - lo), b = lo + 0.618 * (hi - lo); if (at(a).loss < at(b).loss) hi = b; else lo = a; }
  const b = (lo + hi) / 2;
  return [...at(b).p, b];
}
const factors = (k, x) => { const z = k * x / (1 - x + k * x), u = 1 - 2 * z, s = z * (1 - z); return [s, s * u, s * u * u]; };
const warmth = T => 1000 / T - 1000 / 298.15;
const weights = pts => { const n = group(pts, p => p.article); return pts.map(p => 1 / n.get(p.article).length); };

/** The pair's points seen from its second component b: { x (of b), k (ratio of molar volumes), T, d, article }. */
export const asPair = (pts, b) => pts.map(p => { const j = p.ids.indexOf(b), i = 1 - j; return { x: p.x[j], k: p.V[j] / p.V[i], T: p.T, d: p.y - p.ln0, article: p.article }; });
/** The general rule of water: the pairs together, each with the same weight. */
export function fitGeneral(byPair) {
  const rows = [...byPair.values()].flatMap(pts => { const w = weights(pts), W = sum(w); return pts.map((p, i) => ({ f: factors(p.k, p.x).map(a => a * p.k / 4), g: warmth(p.T), d: p.d, w: w[i] / W })); });
  const [A, C, , b] = leastSquares(rows, [4, -2, 0, 0.6], 2);
  return [A, C, b];
}
const generalAt = (g, k) => [g[0] * k / 4, g[1] * k / 4, 0, g[2]];
/** One pair: { k, p, left (articles left out), single (values left out), pts (those kept) }. */
export function fitPair(pts, prior) {
  const k = +mean(pts.map(p => p.k)).toFixed(3), run = use => { const w = weights(use); return leastSquares(use.map((p, i) => ({ f: factors(k, p.x), g: warmth(p.T), d: p.d, w: w[i] })), prior).map(v => +v.toFixed(3)); };
  const off = (p, q) => Math.abs(Math.expm1(viscosityExcess(q, k, p.x, p.T) - p.d));
  let use = pts, p = run(use);
  const left = [];
  for (;;) {   // an article that misses the curve by more than 10 % on average is left out while at least two others follow it
    const m = [...group(use, v => v.article)].map(([a, v]) => [a, mean(v.map(q => off(q, p)))]).sort((a, b) => b[1] - a[1]);
    if (m.length < 3 || m[0][1] < 0.10 || m.filter(v => v[1] < 0.10).length < 2) break;
    left.push(m[0][0]); use = use.filter(v => v.article !== m[0][0]); p = run(use);
  }
  return { k, p, left, pts: use };
}
const missing = (f, pts) => pts.map(q => viscosityExcess(f.p, f.k, q.x, q.T) - q.d);
const r2 = v => +v.toFixed(2);

function main() {
  const pts = points(JSON.parse(readFileSync(new URL("data/transport/liquid_viscosity.json", import.meta.url))).sets);
  const say = console.log, wet = p => p.ids.includes("water"), two = pts.filter(p => p.ids.length === 2), more = pts.filter(p => p.ids.length > 2);
  const log = (p, w) => { const s = sum(w); return sum(w, (v, i) => v / s * Math.log(p.mu[i])); };
  const RULES = { "logarithms, mole fractions (before)": p => p.ln0, "logarithms, mass fractions": p => log(p, p.x.map((v, i) => v * p.MW[i])), "logarithms, volume fractions": p => log(p, p.x.map((v, i) => v * p.V[i])),
    "cube roots, mole fractions": p => 3 * Math.log(sum(p.x, (v, i) => v * Math.cbrt(p.mu[i]))), "Eyring, ideal": p => sum(p.x, (v, i) => v * Math.log(p.mu[i] * p.V[i])) - Math.log(sum(p.x, (v, i) => v * p.V[i])) };
  for (const [name, part] of [["two components, with water", two.filter(wet)], ["two components, without water", two.filter(p => !wet(p))], ["three, with water", more.filter(wet)], ["three, without water", more.filter(p => !wet(p))]]) {
    say(`\n${name}`); for (const [r, f] of Object.entries(RULES)) say(`  ${r}: ${words(part.map(p => f(p) - p.y))}`);
  }

  const pairs = group(two, p => [...p.ids].sort().join("|"));
  const names = [...pairs.keys()].sort().map(k => { const [a, b] = k.split("|"); return a === "water" ? [a, b, k] : b === "water" ? [b, a, k] : [a, b, k]; });
  const seen = new Map(names.map(([, b, k]) => [k, asPair(pairs.get(k), b)]));
  const water = new Map(names.filter(([a]) => a === "water").map(([, b, k]) => [b, seen.get(k)]));
  // without the pairs measured only near one end, where every rule agrees
  const teach = new Map([...water].filter(([, v]) => Math.max(...v.map(p => factors(p.k, p.x)[0])) > 0.1));
  // the general rule first with every article, then without the articles that the pairs' own fits leave out
  let g = fitGeneral(teach);
  const clean = new Map([...teach].map(([b, v]) => [b, fitPair(v, generalAt(g, mean(v.map(p => p.k)))).pts]));
  g = fitGeneral(clean).map(r2);
  const held = [...clean].map(([b, v]) => { const o = fitGeneral(new Map([...clean].filter(([c]) => c !== b))); return { b, d: v.map(p => viscosityExcess(generalAt(o, p.k), p.k, p.x, p.T) - p.d), rule: v.map(p => viscosityExcess(generalAt(o, p.k), p.k, p.x, p.T)) }; });
  say(`\nGeneral rule for water, A, C and b at a volume ratio of 4: ${g.join(", ")}. Each pair calculated with the numbers of the others:`);
  for (const { b, d } of held.sort((a, c) => spread(c.d).mean - spread(a.d).mean)) say(`  ${b}: ${words(d)}, middle measured over calculated ${Math.exp(-quantile(d, 0.5)).toFixed(2)}`);
  const all = held.flatMap(h => h.d);
  say(`  all values: ${words(all)}`);
  const even = held.flatMap(h => { const q = []; for (let i = 0; i < 100; i++) q.push(quantile(h.d, (i + 0.5) / 100)); return q; });   // every pair the same weight
  const inside = held.map(h => mean(h.d.map((d, i) => { const [lo, hi] = generalRange(h.rule[i], [0.65, 1.52]); return Math.exp(-d) >= lo && Math.exp(-d) <= hi ? 1 : 0; })));
  say(`  inside the range that the result states (narrower where the rule's excess is small), every pair the same weight: ${(100 * mean(inside)).toFixed(0)} of 100`);
  const between = d => [Math.exp(-quantile(d, 0.95)), Math.exp(-quantile(d, 0.05))].map(r2);

  const fits = names.map(([a, b, k]) => { const v = seen.get(k), kv = mean(v.map(p => p.k)), f = fitPair(v, a === "water" ? generalAt(g, kv) : [0, 0, 0, 0]); return { a, b, key: k, all: v, ...f, d: missing(f, v), before: spread(v.map(p => -p.d)) }; });
  // which are shipped: water always (when it was measured away from the ends); others when the logarithms miss them by more than 10 % and the fit halves that
  const ship = fits.filter(f => (f.a === "water" ? teach.has(f.b) : f.all.length >= 8 && f.before.mean > 10 && spread(f.d).mean < f.before.mean / 2));
  for (const w of [true, false]) {
    const part = ship.filter(f => (f.a === "water") === w);
    say(`\nFitted pairs ${w ? "with" : "without"} water: ${part.length} of ${fits.filter(f => (f.a === "water") === w).length}; all values, those left out too: ${words(part.flatMap(f => f.d))}; before: ${words(part.flatMap(f => f.all.map(p => -p.d)))}`);
    say(`  values followed: ${words(part.flatMap(f => missing(f, f.pts)))}`);
    if (w) for (const f of part) say(`  ${f.b}: ${words(missing(f, f.pts))}${f.left.length ? `; left out ${f.left.join(", ")}` : ""}`);
    else say(`  left out: ${part.filter(f => f.left.length).map(f => `${f.a} + ${f.b} ${f.left.join(", ")}`).join("; ") || "none"}`);
    // held back: one article at a time, and the warmest third
    const one = [], oneBefore = [], warm = [], still = [], spreadT = [], cold = [];
    for (const f of part) {
      const prior = w ? generalAt(g, f.k) : [0, 0, 0, 0], arts = [...group(f.pts, p => p.article).keys()];
      if (arts.length > 1) for (const a of arts) { const rest = f.pts.filter(p => p.article !== a), q = f.pts.filter(p => p.article === a); one.push(...missing(fitPair(rest, prior), q)); oneBefore.push(...q.map(p => -p.d)); }
      const Ts = f.pts.map(p => p.T), lo = Math.min(...Ts), hi = Math.max(...Ts), cut = lo + 0.5 * (hi - lo);
      if (hi - lo >= 30) { const h = fitPair(f.pts.filter(p => p.T <= cut), prior), q = f.pts.filter(p => p.T > cut + 10); warm.push(...missing(h, q)); still.push(...q.map(p => viscosityExcess(h.p, h.k, p.x, cut) - p.d)); spreadT.push(...missing(f, q)); cold.push(...missing(fitPair(f.pts.filter(p => p.T <= lo + 6), prior), f.pts.filter(p => p.T > lo + 16))); }
    }
    say(`  an article the fit had not seen: ${words(one)}; before: ${words(oneBefore)}`);
    say(`  10 K and more above the temperatures of the fit (the colder half): equation continued ${words(warm)}; held at its last value ${words(still)}; the fit that saw them ${words(spreadT)}`);
    say(`  fitted to the coldest 6 K only, the values from 16 K above it: ${words(cold)}`);
    main[w ? "wet" : "dry"] = { other: between(one), cold: spread(cold).p95, warm: spread(warm).p95 };
  }

  // three components: no fit has seen them
  const rec = new Map(ship.map(f => [f.key, f]));
  const mix = (p, power, volumes) => { const q = volumes ? p.x.map((v, i) => v * p.V[i]) : p.x, Q = sum(q); return p.ln0 + sum(p.ids, (_, i) => sum(p.ids, (_, j) => {
    if (j <= i) return 0;
    const s = p.x[i] + p.x[j], share = ((q[i] + q[j]) / Q) ** power, f = rec.get([p.ids[i], p.ids[j]].sort().join("|"));
    if (!(s > 0)) return 0;
    if (f) return share * viscosityExcess(f.p, f.k, (f.b === p.ids[j] ? p.x[j] : p.x[i]) / s, p.T);
    if (p.ids[i] !== "water" && p.ids[j] !== "water") return 0;
    const [w, o] = p.ids[i] === "water" ? [i, j] : [j, i], k = p.V[o] / p.V[w];
    return share * viscosityExcess(generalAt(g, k), k, p.x[o] / s, p.T);
  })); };
  say("\nThree components, from the pairs:");
  for (const w of [false, true]) {
    const part = more.filter(p => wet(p) === w);
    say(` ${w ? "with" : "without"} water, before: ${words(part.map(p => p.ln0 - p.y))}`);
    for (const volumes of [false, true]) for (const n of [1, 2, 3]) say(`  weight of a pair: its share of the ${volumes ? "volume" : "molecules"}, power ${n}: ${words(part.map(p => mix(p, n, volumes) - p.y))}`);
    if (w) for (const [k, v] of group(part, p => p.ids.join(" + "))) say(`  ${k}: ${words(v.map(p => mix(p, 2, true) - p.y))}; before ${words(v.map(p => p.ln0 - p.y))}`);
  }
  const whole = p => p.ids.every((a, i) => p.ids.every((b, j) => j <= i || rec.has([a, b].sort().join("|")) || (a !== "water" && b !== "water")));
  const three = w => more.filter(p => wet(p) === w && whole(p) && p.ids.some((a, i) => p.ids.some((b, j) => j > i && rec.has([a, b].sort().join("|"))))).map(p => mix(p, 2, true) - p.y);

  const rest = fits.filter(f => f.a !== "water").flatMap(f => (rec.has(f.key) ? [] : f.all.map(p => -p.d)));
  say(`\nWithout water, all two-component values with the fitted pairs used: ${words(fits.filter(f => f.a !== "water").flatMap(f => (rec.has(f.key) ? f.d : f.all.map(p => -p.d))))}`);
  say(`  the pairs that stay with the logarithms: ${words(rest)}`);
  const dry = fits.filter(f => f.a !== "water").flatMap(f => f.all.map(p => -p.d));
  const ends = (v, i) => { const lo = quantile(v, 0), hi = quantile(v, 1); return i ? (hi > 0.85 ? 1 : +hi.toFixed(2)) : lo < 0.15 ? 0 : +lo.toFixed(2); };
  const doc = {
    _about: "Viscosity of liquid mixtures (src/thermo/liquid-viscosity.js): the excess of a pair over the sum of logarithms, D = z(1-z)(A + C(1-2z) + E(1-2z)^2) exp(b(1000/T - 1000/298.15)), z = k x_b/(x_a + k x_b). Written by validation/liquid_viscosity_fit.mjs --write. A pair's record: k, p [A, C, E, b], T the measured temperatures (K), x the measured mole fractions of b (0 and 1 where they come near the ends), n values, range (measured over calculated, 5 and 95 of 100 values), error [mean, worst] in %, articles, left_out (articles that disagree with at least two others).",
    tier: "fitted",
    source: "Fitted to measured viscosities of mixtures up to 10 bar, validation/data/transport/liquid_viscosity.json: the NIST TRC ThermoML Archive (each article by its DOI) and two articles read by hand",
    source_ids: ["thermoml-bulk-liquid-viscosity", "howard-1958-acetone-water", "koohyar-2012-acids-water"],
    general: { tier: "predicted", p: g, ratio: [Math.min(...[...clean.values()].map(v => mean(v.map(p => p.k)))), Math.max(...[...clean.values()].map(v => mean(v.map(p => p.k))))].map(r2), range: between(even), pairs: clean.size },
    logarithms: { tier: "predicted", range: between(dry) }, several: { water: between(three(true)), other: between(three(false)) }, another: { water: main.wet.other, other: main.dry.other }, beyond: Object.fromEntries([["water", main.wet], ["other", main.dry]].map(([k, v]) => [k, { narrow: r2(1 + v.cold / 100), wide: r2(1 + v.warm / 100) }])),
    pairs: Object.fromEntries(ship.map(f => { const m = missing(f, f.pts), s = spread(m), T = f.pts.map(p => p.T), x = f.pts.map(p => p.x);
      return [`${f.a}|${f.b}`, { a: f.a, b: f.b, k: f.k, p: f.p, T: [Math.min(...T), Math.max(...T)].map(v => +v.toFixed(1)), x: [ends(x, 0), ends(x, 1)], n: f.pts.length, range: between(m), error: [+s.mean.toFixed(1), +s.max.toFixed(0)], articles: [...group(f.pts, p => p.article).keys()], ...(f.left.length ? { left_out: f.left } : {}) }]; })),
  };
  const head = { ...doc }; delete head.pairs;
  const text = `${JSON.stringify(head, null, 1).slice(0, -2)},\n "pairs": {\n${Object.entries(doc.pairs).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n }\n}\n`;
  say(`\nRanges: general ${doc.general.range}, logarithms ${doc.logarithms.range}, several ${JSON.stringify(doc.several)} (n ${three(true).length}, ${three(false).length}), another ${JSON.stringify(doc.another)}, beyond ${JSON.stringify(doc.beyond)}; ${ship.length} pairs, ${(text.length / 1000).toFixed(0)} kB`);
  if (process.argv.includes("--write")) writeFileSync(OUT, text);
  else if (readFileSync(OUT, "utf8") !== text) say("The stored file differs: --write updates it.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
