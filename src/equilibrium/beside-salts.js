/**
 * A method that knows whole molecules only (NRTL, UNIQUAC, Wilson, Mod. UNIFAC 2.0, the ideal solution, Peng–Robinson, SRK) in a flowsheet that has
 * salts elsewhere (proposal 0035, step E4; the open point of decision 2026-12-30-01).
 *
 * The system of the molecules alone is built as if the salts did not exist, so it gives the same digits. This wrapper only keeps the places of the
 * salts in every list: a composition with the salts at 0 goes in without them, and every list that comes out gets them back. A stream that really
 * carries a salt is refused with the reason (src/thermo/method-scope.js).
 */
import { fail } from "../util/errors.js";
import { cannotDescribe } from "../thermo/method-scope.js";
import { NV_PSAT_KPA } from "../thermo/system.js";

// what a salt has in a list of one value per component, where 0 would be wrong: it stays in the liquid, as a nonvolatile component
const LN_K = Math.log(NV_PSAT_KPA / 100);
const FILL = { gammas: 1, gamma: 1, psat: NV_PSAT_KPA, lnKValues: LN_K, lnKAssociation: LN_K, phi: 1, phiSat: 1, poynting: 1, lnFugacity: -Infinity, boilingPoints: NaN };
const NO_WRAP = new Set(["warnings", "extrapolations"]);

export function besideSalts({ ids, names, MW, electrolyte, fluid, info }) {
  const n = ids.length, at = ids.map((_, i) => i).filter(i => !electrolyte[i]), m = at.length;
  const base = { ids, names, electrolyte };
  const expand = (v, fill) => { const out = new Array(n).fill(fill); at.forEach((i, k) => { out[i] = v[k]; }); return out; };
  const isList = v => (Array.isArray(v) || v instanceof Float64Array) && v.length;
  const STRICT = new Set(["flash", "bubbleT", "bubbleP", "dewT", "dewP"]);
  // every stream is a flash, so a salt is refused there; a unit's own trial compositions (one pure component after the other) drop it
  const shrink = (v, strict = false) => {
    if (!isList(v) || v.length !== n || typeof v[0] !== "number") return v;
    if (strict && v.some((x, i) => electrolyte[i] && x > 1e-12)) {
      const no = cannotDescribe(fluid.model, base, v);
      throw fail("NOT_AVAILABLE", `${info?.method ?? fluid.model}: ${no.reason}. What to do: ${no.remedy}.`, { component: no.id });
    }
    const out = at.map(i => v[i]), s = out.reduce((a, b) => a + b, 0), all = v.reduce((a, b) => a + b, 0);
    return Math.abs(s - all) <= 1e-12 ? out : out.map(x => (s > 0 ? x * all / s : all / m));
  };
  // a result: every list with one number per molecule gets the salts back, in the phases too
  const grow = (r, key, depth = 0) => {
    if (isList(r)) return r.length === m && (typeof r[0] === "number" || r[0] === null) ? expand(r, FILL[key] ?? 0) : depth < 3 && typeof r[0] === "object" && ["phases"].includes(key) ? r.map(x => grow(x, key, depth + 1)) : r;
    if (!r || typeof r !== "object" || depth > 2) return r;
    const out = { ...r };
    for (const k of ["y", "x", "z", "composition", "gamma", "phi", "phiSat", "poynting", "lnFugacity", "lnPhi", "phases", "incipient", "dimers"]) if (r[k] && typeof r[k] === "object") out[k] = grow(r[k], k, depth + 1);
    return out;
  };
  const wrap = (fn, key) => (...a) => grow(fn(...a.map((v, k) => (k === 0 && v && v.z ? { ...v, z: shrink(v.z, true) } : shrink(v, STRICT.has(key))))), key);
  const sys = { ...fluid };
  for (const [k, v] of Object.entries(fluid)) if (typeof v === "function" && !NO_WRAP.has(k)) sys[k] = wrap(v, k);
  // ln phi of a salt: as if it hardly left the liquid; its vapour is never there
  if (fluid.lnPhi) sys.lnPhi = (a, b, c, d) => { const liquid = (d ?? "vapour") === "liquid"; return expand(fluid.lnPhi(shrink(a), shrink(b), shrink(c), d), liquid ? LN_K : 0); };
  if (fluid.eos) {
    // a place holder that never evaporates, for the first guesses that go through every component (Wilson's K-values); its amount is always 0
    const salt = { name: "salt", Tc_K: 1000, Pc_Pa: 1, omega: 0 };
    const state = (T, P, x, ph) => { const s = fluid.eos.state(T, P, shrink(x), ph); return { ...s, lnPhi: expand(s.lnPhi, 0) }; };   // for the stability tests: a salt has no part in them
    sys.eos = { ...fluid.eos, n, comps: expand(fluid.eos.comps, salt), state, psat: (i, ...a) => (electrolyte[i] ? NV_PSAT_KPA : fluid.eos.psat(at.indexOf(i), ...a)), lnPhi: (T, P, x, ph) => state(T, P, x, ph).lnPhi };
  }
  const keep = (list, fill) => (Array.isArray(list) ? expand(list, fill) : list);
  return Object.assign(sys, {
    ids, names, n, MW, electrolyte, molecules: fluid,
    nonvolatile: expand(fluid.nonvolatile ?? new Array(m).fill(false), true), ...(fluid.henry ? { henry: keep(fluid.henry, false) } : {}),
    ...(fluid.solid ? { solid: keep(fluid.solid, false) } : {}), ...(fluid.fusion ? { fusion: keep(fluid.fusion, null) } : {}), ...(fluid.solubility ? { solubility: keep(fluid.solubility, null) } : {}),
    info: { ...info, ...(info?.components ? { components: expand(info.components, null).map((c, i) => c ?? { id: ids[i], name: names[i], Tc_K: null, Tb_K: null }) } : {}) },
  });
}
