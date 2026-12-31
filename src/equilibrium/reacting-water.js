/**
 * What a reactor needs from water with ions (proposal 0035, step E7; layer 2): the concentration and the activity of everything that is really in the
 * liquid, its volume, and how a reaction changes the whole components of a stream. A system with ions carries it as `sys.water`.
 *
 *   const w = reactingWater(liq, userData);
 *   w.read(T, l)            the liquid l (mol of whole components) at T: { C, a, lna, m3, kg_m3, assumed, pH }, by species id; C in mol/m3
 *   w.change(rx)            mol of each whole component per mol of the reaction: as it is written, or found where it names ions
 *   w.amounts(n0, nus, x)   n0 + sum of x_r nu_r, written again where a component would become negative (whole-components.js); null where there is not enough
 */
import { saltsOf, volumeOf } from "../thermo/electrolyte/solution.js";
import { isIon, isSpecies, listSalts, species as speciesRecord } from "../thermo/electrolyte/ions.js";
import { inWater, waterName } from "../reactions/aqueous.js";
import { choices, dot, linear, wholeComponents } from "./whole-components.js";
import { solventSpecies, tooMuchAlcohol } from "../thermo/electrolyte/alcohols.js";
import { fail } from "../util/errors.js";

export function reactingWater(liq, ud = null) {
  const { ids, n, iw, roles } = liq, { exchange, settle } = wholeComponents(liq), zero = () => new Array(n).fill(0);
  const keyOf = ids.map(id => Object.keys(inWater(id, ud)));

  /** The species of an evaluated liquid. A substance that is not there has C = 0 and ln a = -Infinity: it is left out, and reads as 0. */
  function read(T, l) {
    const e = liq.evaluate(T, l), r = e.solution, kg = e.kg * (r?.water_kg ?? 1), v = volumeOf(saltsOf(liq, e, ud).salts, kg, T);
    const C = { H2O: kg / 0.018015268 / v.m3 }, lna = { H2O: e.lnaw }, a = { H2O: Math.exp(e.lnaw) };
    if (r) e.solver.sys.species.forEach((s, i) => { const none = r.molality[i] < 1e-19; C[s] = none ? 0 : r.molality[i] * kg / v.m3; lna[s] = none ? -Infinity : r.lnActivity[i]; a[s] = none ? 0 : Math.exp(r.lnActivity[i]); });
    ids.forEach((id, i) => {
      if (roles[i].kind === "other") { const m = l[i] / kg; C[id] = l[i] / v.m3; a[id] = m; lna[id] = m > 0 ? Math.log(m) : -Infinity; }
      else if (roles[i].kind === "solvent") {   // 1 mol/kg, very dilute in water, as for every other molecule
        const m = l[i] / kg; C[id] = l[i] / v.m3; lna[id] = m > 0 ? e.lnp[i] - liq.diluteK(i, T) : -Infinity; a[id] = Math.exp(lna[id]);
      }
      else for (const s of keyOf[i]) if (!(s in C)) { C[s] = 0; a[s] = 0; lna[s] = -Infinity; }   // a component of the stream that is not in this liquid
    });
    if (!r) for (const s of ["H+", "OH-"]) { C[s] = NaN; a[s] = NaN; lna[s] = NaN; }
    return { C, a, lna, ...v, kg, pH: r && !tooMuchAlcohol(liq, l) ? r.pH : null, e };
  }

  /** The whole components that a net reaction changes, the fewest that will do. */
  function written(net, name) {
    const { sys, rows } = exchange(), own = Object.entries(net).filter(([s]) => s !== "H2O").map(([s, v]) => [roles[ids.indexOf(s)]?.kind === "solvent" ? solventSpecies(s) : s, v]);
    const lacking = own.map(([s]) => s).filter(s => (isSpecies(s) ? !sys?.species.includes(s) : !ids.includes(s)));
    const help = s => { const salt = isIon(s) && listSalts().find(q => q.ions[s]); return isIon(s) ? `a component that gives ${waterName(s, ud)} (${s})${salt ? `, for example ${salt.formula}` : ""}` : waterName(s, ud); };
    if (lacking.length) throw fail("BAD_INPUT", `${name}: ${lacking.map(help).join(" and ")} is not among the components of this simulation (${liq.names.join(", ")}). What to do: add it; its flow in the feed can be zero.`);
    const goal = sys ? Array.from(sys.conservedOf(Object.fromEntries(own.filter(([s]) => isSpecies(s))))) : [0];
    goal[goal.length - 1] += net.H2O ?? 0;
    ids.forEach((id, i) => { if (i !== iw && !roles[i].dissolves) goal.push(net[id] ?? 0); });
    for (let k = 1; k <= Math.min(n, 6); k++) for (const S of choices(n, k)) {
      const A = S.map(i => rows.map(r => r[i])), x = linear(A.map(a => A.map(b => dot(a, b))), A.map(a => dot(a, goal)), 1e-12);
      if (!x || x.some(v => Math.abs(v) < 1e-12) || !goal.every((g, r) => Math.abs(S.reduce((s, _, q) => s + A[q][r] * x[q], 0) - g) < 1e-9)) continue;
      const nu = zero();
      S.forEach((i, q) => { nu[i] = Math.abs(x[q] - Math.round(x[q])) < 1e-9 ? Math.round(x[q]) : x[q]; });
      return nu;
    }
    const ion = own.find(([s, v]) => v > 0 && isIon(s))?.[0];
    throw fail("BAD_INPUT", `${name}: what it makes cannot be written with the components of this simulation (${liq.names.join(", ")}). What to do: add the salt that ${ion ? `${waterName(ion, ud)} (${ion})` : "the new ions"} forms here; its flow in the feed can be zero.`);
  }
  const found = new WeakMap();
  function change(rx) { if (!found.has(rx)) found.set(rx, changeOf(rx)); return found.get(rx); }
  function changeOf(rx) {
    const keys = Object.keys(rx.stoichiometry);
    if (!keys.some(k => isIon(k) || (isSpecies(k) && !speciesRecord(k).component))) {
      const missing = keys.filter(k => !ids.includes(k));
      if (missing.length) throw fail("BAD_INPUT", `${rx.name}: ${missing.map(k => waterName(k, ud)).join(", ")} ${missing.length > 1 ? "are" : "is"} in the reaction but not a component of this simulation (${liq.names.join(", ")}). What to do: add ${missing.length > 1 ? "them" : "it"}; the flow in the feed can be zero.`);
      return ids.map(id => rx.stoichiometry[id] ?? 0);
    }
    return written(rx.species, rx.name);
  }
  function amounts(n0, nus, x) {
    const F = n0.reduce((a, v) => a + v, 0), l = n0.map((v, i) => (v + nus.reduce((s, nu, r) => s + nu[i] * x[r], 0)) / F), got = settle(l);
    return got && got.map(v => (v < 1e-15 ? 0 : v) * F);
  }
  return { read, change, amounts };
}
