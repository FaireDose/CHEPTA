/**
 * The stages of a column whose liquid holds ions (proposal 0035, step E9): absorber, stripper and distillation with the methods "PITZER" and "ENRTL".
 * The column engine (./engine.js) reads the input, chooses the specifications and writes the result; this file finds the state of every stage.
 *
 * Why not the engine's own variables. Where caustic uses up an acid gas, the pressure of the gas falls by ten or more decades on one stage, and by as many again
 * on the next one. The engine's variables (both flows of every component) and its residuals in mol/s cannot follow that. Here
 *
 *   unknowns of stage j    ln l_ij (the liquid's amounts of whole components), T_j, ln V_j
 *   the vapour             v_ij = V_j p_i(l_j, T_j) / P     (ideal gas; the ions and the exact slopes: src/thermo/electrolyte/liquid.js)
 *   material               ln(out_ij) - ln(in_ij) = 0       (relative, so a trace of 1e-60 counts as much as the water)
 *   sum                    ln(sum_i p_i / P) = 0
 *   energy                 in - out + duty = 0
 *
 * The equations are those of the engine (Naphtali and Sandholm's, with the sources there), the equilibrium put into the others. For a trace, p_i is proportional to
 * l_i, so its equation is a straight line in ln l and one step solves it, over any number of decades.
 *
 * Newton's method on all stages together, with exact slopes. Where it does not converge from the first guess: the start-up of the real column in time. Every stage
 * keeps a holdup of w l_j (w: residence time over time step), the column starts filled with its liquid feed, and implicit time steps grow until w is zero: the
 * relaxation method of columns (H. Komatsu, J. Chem. Eng. Japan 10 (1977) 200-205, free at https://doi.org/10.1252/jcej.10.200, uses it for a column with a
 * reaction), here with a Newton solve in every step. A steep pH front then moves to its stage by itself.
 *
 * Working components. A salt that holds a volatile acid or base of the list (NaHCO3 beside CO2, NH4Cl beside NH3) is written as that gas and caustic or acid:
 * NaHCO3 = NaOH + CO2. Then what evaporates can never be more than there is, no amount is negative, and what does not evaporate is only carried. The result is written
 * with the components of the flowsheet again (src/equilibrium/whole-components.js), with the least change.
 */
import { ionLiquid } from "../../thermo/electrolyte/liquid.js";
import { T_MIN, T_MAX, M_WATER } from "../../thermo/electrolyte/water.js";
import { dissociationReactions, species } from "../../thermo/electrolyte/ions.js";
import { dissolved } from "../../equilibrium/speciation.js";
import { wholeComponents } from "../../equilibrium/whole-components.js";
import { tooMuchAlcohol } from "../../thermo/electrolyte/alcohols.js";
import { componentRecord } from "../../thermo/components.js";
import { fail, failRange, isCheptaError } from "../../util/errors.js";
import { checkTime } from "../../util/progress.js";

const sum = v => { let s = 0; for (const x of v) s += x; return s; };
/** Below this molality a component is so dilute that its pressure is proportional to its amount: the ions are found at this molality. */
const DILUTE = 1e-15;
/** J/mol: the energy balance of a stage is divided by this times the flow through it. */
const H_SCALE = 1e4;
const DT = 0.05;

// ---- working components

const ACID_OF = { "Cl-": "hydrogen-chloride", "NO3-": "nitric-acid", "SO4-2": "sulfuric-acid", "HSO4-": "sulfuric-acid" }, BASE_OF = { "Na+": "sodium-hydroxide", "K+": "potassium-hydroxide" };
const exists = (id, ud) => { try { componentRecord(id, ud); return true; } catch (e) { if (!isCheptaError(e)) throw e; return false; } };
/** The molecule that an ion comes from (acetic acid for acetate), or null. */
function parentMolecule(id) {
  for (let s = id, k = 0; k < 4; k++) {
    const c = species(s).component;
    if (c) return c;
    const r = dissociationReactions().find(q => q.stoichiometry[s] > 0 && Object.keys(q.stoichiometry).some(x => q.stoichiometry[x] < 0 && x !== "H2O" && x !== s))
      ?? dissociationReactions().find(q => q.stoichiometry[s] < 0);
    s = r && Object.keys(r.stoichiometry).find(x => x !== s && x !== "H+" && x !== "H2O");
    if (!s) return null;
  }
  return null;
}
/** The acid, base or molecule that an ion belongs to, as a component id, or null. */
function parentOf(ion, ud) {
  if (ACID_OF[ion]) return ACID_OF[ion];
  if (BASE_OF[ion]) return BASE_OF[ion];
  const id = parentMolecule(ion);
  if (id) return id;
  const m = /^([A-Z][a-z]?)\+(\d?)$/.exec(ion), text = m ? `salt:${m[2] ? `${m[1]}(OH)${m[2]}` : `${m[1]}OH`}` : /^[A-Z][a-z]?-$/.test(ion) ? `salt:H${ion.slice(0, -1)}` : null;
  return text && exists(text, ud) ? text : null;
}
/**
 * The components the stages are solved with, and how those of the flowsheet are written in them.
 * @returns {{ ids: string[], volatile: boolean[], to: (u: number[]) => number[], B: number[][], same: boolean }}  B[k][i]: mol of working component k in 1 mol of i
 */
export function workingComponents(user, userData) {
  const { ids, iw, roles } = user, gases = new Set(ids.filter((_, i) => user.volatile[i] && i !== iw && roles[i].dissolves));
  const out = ["water"], rows = [];
  const at = id => { let k = out.indexOf(id); if (k < 0) { k = out.length; out.push(id); } return k; };
  let same = true;
  ids.forEach((id, i) => {
    const parts = new Map(), add = (key, v) => parts.set(key, (parts.get(key) ?? 0) + v);
    const ions = roles[i].dissolves && roles[i].kind === "ions" && !gases.has(id) ? Object.entries(dissolved(id).species) : [];
    const owner = ions.map(([s]) => (s === "H+" || s === "OH-" ? null : parentOf(s, userData)));
    if (ions.length === 2 && owner.some(o => gases.has(o)) && owner.every(Boolean)) {
      // both ions as their own acid or base; what is too much of H+ and OH- is water
      ions.forEach(([s, nu], q) => { add(owner[q], nu / (dissolved(owner[q]).species[s] ?? 1)); });
      const water = whole(user, id, [...parts], userData);
      if (water !== null) { if (water) add("water", water); same = false; } else { parts.clear(); add(id, 1); }
    } else add(id, 1);
    rows[i] = parts;
  });
  if (same) out.splice(0, 1, ...ids); else for (const p of rows) for (const k of p.keys()) at(k);   // nothing rewritten: the flowsheet's own list, in its order
  const B = out.map(k => rows.map(p => p.get(k) ?? 0));
  const volatile = out.map(id => { const i = ids.indexOf(id); return i >= 0 && user.volatile[i]; });
  return { ids: out, volatile, same, B, to: u => B.map(r => { let s = 0; for (let i = 0; i < u.length; i++) if (r[i]) s += r[i] * u[i]; return s; }) };
}
/** The water that makes `parts` the same solution as 1 mol of `id` (below zero: they make water), or null where they are not. */
function whole(user, id, parts, ud) {
  const names = [...new Set([id, ...parts.map(p => p[0])])], one = ionLiquid(["water", ...names], ud, user.model), { sys } = one.solverFor(names.map((_, k) => k + 1));
  const of = k => sys.conserved.map(r => r[k]), left = of(0), last = left.length - 1;
  for (const [p, v] of parts) of(names.indexOf(p)).forEach((x, r) => { left[r] -= v * x; });
  return left.every((v, r) => r === last || Math.abs(v) < 1e-9) ? left[last] : null;
}

// ---- the solver

/**
 * @param {object} o
 * @param {object} o.ions  { ids, userData, model } of the system
 * @param {number} o.P  kPa
 * @param {object} o.inp  the engine's checked input
 * @param {number[][]} o.fJ  mol/s of each component fed to each stage;  o.HF  W: the enthalpy of the feeds and the duty of each stage
 * @param {object|null} o.start  an earlier answer: stages with l, T_K, V_mol_s (or v)
 * @param {{ bandMatrix: Function, bandAt: Function, bandSolve: Function }} o.band
 * @returns {{ P: object[], iterations: number, start: string, residuals: object, tried: string[] }}  P: each stage as the engine's own (components of the flowsheet)
 */
export function solveIonStages({ ions, P, inp, fJ, HF, start = null, startOnly = false, quick = false, cap = Infinity, paScale = 1, band }) {
  const user = ions.liquid, work = ions.work, W = work.liquid, vol = work.volatile, { N, F, hasCondenser, hasReboiler, slot } = inp;
  const n = W.n, iw = W.iw, total = inp.condenser === "total", vl = inp.vl, cs = inp.cspec;
  user.reset(); W.reset();
  const f = fJ.map(work.to), feedAll = Array.from({ length: n }, (_, i) => sum(f.map(r => r[i])));
  const lnP = Math.log(P), FLOOR = 1e-250 * F;   // a trace that falls further, on many stages of a long column, stays there
  // a component made of others can be fed with less water than it takes (NaHCO3 as NaOH + CO2): water is never short in a real column
  if (!(feedAll[iw] > 0)) throw fail("BAD_INPUT", "Column: the feeds hold no water, so a method for salts in water has no liquid here. Feed water, or use another property method in this column.");

  // ---- draws, pumparounds and the extra unknown of a stage (the engine's conventions)
  const UJ = new Array(N).fill(0), WJ = new Array(N).fill(0), sU = new Array(N).fill(0), sW = new Array(N).fill(0), free = new Array(N).fill(null), Upa = new Array(N).fill(0);
  for (const d of inp.draws) {
    const liq = d.phase === "liquid";
    if (d.free) free[d.stage] = d; else if (d.share != null) (liq ? sU : sW)[d.stage] += d.share / (1 - d.share); else (liq ? UJ : WJ)[d.stage] += d.rate;
  }
  // Moles of the stages' components for one mole of the flowsheet's (NaHCO3 is two: NaOH and CO2). What the user gives in mol, a flow or a ratio, is meant in the
  // flowsheet's own; the numbers are found from the answer, and the column is solved again with them until they stay (below)
  const cL = new Array(N).fill(1), rateOf = q => q.rate * paScale * cL[q.from];
  const setPumparounds = () => { Upa.fill(0); for (const q of inp.pumparounds) Upa[q.from] += rateOf(q); };
  setPumparounds();
  const extra = j => (j === 0 && vl) || !!free[j], m = n + 3, nT = n, nV = n + 1, nX = n + 2, nv = N * m;
  // where a component that never evaporates can be: below its feed, and where a pumparound brings it
  const here = Array.from({ length: n }, (_, i) => {
    const on = new Array(N).fill(vol[i] && feedAll[i] > 0);
    if (!vol[i]) for (let pass = 0; pass <= inp.pumparounds.length; pass++) for (let j = 0; j < N; j++) on[j] ||= f[j][i] > 0 || (j > 0 && on[j - 1]) || inp.pumparounds.some(q => q.to === j && on[q.from]);
    return on;
  });

  // ---- one stage
  const memory = Array.from({ length: N }, () => ({ last: null })), memoryT = Array.from({ length: N }, () => ({ last: null })), heat = new Array(N).fill(null), memoryP = Array.from({ length: N }, () => ({ last: null })), memoryC = { last: null };
  /** The stage at its unknowns: flows, enthalpies and their slopes by the stage's own unknowns. */
  function stage(j, u, slopes = true) {
    const o = j * m, T = u[o + nT], V = Math.exp(u[o + nV]), l = new Array(n).fill(0), le = new Array(n).fill(0);
    if (!(T >= T_MIN && T <= T_MAX)) throw failRange("OUT_OF_RANGE", "A trial temperature is outside the range of the ion model.");
    for (let i = 0; i < n; i++) if (here[i][j]) l[i] = Math.exp(u[o + i]);
    const kg = l[iw] * M_WATER;
    for (let i = 0; i < n; i++) le[i] = l[i] > 0 && i !== iw && W.roles[i].dissolves && vol[i] ? Math.max(l[i], DILUTE * kg) : l[i];
    let strong = 0;
    for (let i = 0; i < n; i++) if (!vol[i]) strong += le[i];
    if (2 * strong > 90 * kg) throw failRange("OUT_OF_RANGE", "A trial liquid is far too strong for the ion model.");
    const e = W.evaluate(T, le, { slopes: slopes ? true : "T", memory: memory[j] });
    const c = Array.from({ length: m }, () => null), L = sum(l), v = new Array(n).fill(0), hG = new Array(n).fill(0);
    // a total condenser that cools below the boiling point: its liquid leaves with the heat of the lower temperature
    const h = j === 0 && inp.subcool ? W.evaluate(T - inp.subcool, le, { slopes: "T", memory: memoryC }).h : e.h;
    const HL = l.reduce((a, x, i) => a + (x > 0 ? x * h[i] : 0), 0);
    const s = { j, T, V, L, l, v, HL, HV: 0, p: 0, r: extra(j) ? u[o + nX] : 1, d: c, liquid: e };
    const lnp = e.lnp.map((x, i) => (x === null || !vol[i] ? null : x + (le[i] !== l[i] ? Math.log(l[i] / le[i]) : 0)));
    s.lnp = lnp;
    for (let i = 0; i < n; i++) if (lnp[i] !== null) {
      const x = Math.exp(lnp[i] - lnP);
      s.p += x;
      if (!(j === 0 && total)) { v[i] = V * x; hG[i] = W.hGas(i, T); s.HV += v[i] * hG[i]; }
    }
    if (j === 0 && total) for (let i = 0; i < n; i++) v[i] = V * l[i] / L;
    if (!Number.isFinite(HL + s.HV + s.p)) throw failRange("OUT_OF_RANGE", "A property is not finite at a trial point.");
    if (!slopes) return s;
    // slopes: dl, dv, dL, dHL, dHV, dT, dV, dp by each unknown
    // the heat capacity: what the ions add to it changes slowly, so it is calculated again only where the liquid has changed
    const own = W.idealCapacity(T, l), kept = heat[j], strength = e.solution?.ionicStrength ?? 0;
    if (!kept || Math.abs(T - kept.T) > 4 || Math.abs(strength - kept.strength) > 0.05 * (0.2 + kept.strength)) {
      const back = T + DT > T_MAX ? -DT : DT, HL = l.reduce((a, x, i) => a + (x > 0 ? x * e.h[i] : 0), 0), e2 = W.evaluate(T + back, le, { slopes: "T", memory: memoryT[j] });
      let H2 = 0;
      for (let i = 0; i < n; i++) if (l[i] > 0) H2 += l[i] * e2.h[i];
      heat[j] = { T, strength, C: ((H2 - HL) / back - own) / kg };
    }
    const blank = () => ({ l: null, v: new Float64Array(n), L: 0, V: 0, T: 0, HL: 0, HV: 0, p: 0, r: 0 });
    for (let k = 0; k < n; k++) {
      if (!(l[k] > 0)) continue;
      const d = (c[k] = blank());
      d.l = k; d.L = l[k]; d.HL = l[k] * h[k];
      for (let i = 0; i < n; i++) if (lnp[i] !== null) {
        const g = e.dlnp[i][k] * le[k], x = Math.exp(lnp[i] - lnP) * g;
        d.p += x;
        if (!(j === 0 && total)) { d.v[i] = V * x; d.HV += V * x * hG[i]; }
      }
      if (j === 0 && total) for (let i = 0; i < n; i++) d.v[i] = v[i] * ((i === k ? 1 : 0) - l[k] / L);
    }
    const t = (c[nT] = blank()), b = (c[nV] = blank()), x = (c[nX] = blank());
    t.T = 1; t.HL = own + heat[j].C * kg; b.V = V; x.r = 1;
    for (let i = 0; i < n; i++) {
      if (lnp[i] !== null) {
        const y = Math.exp(lnp[i] - lnP), g = e.dlnp_dT[i];
        t.p += y * g;
        if (!(j === 0 && total)) { t.v[i] = v[i] * g; t.HV += v[i] * (g * hG[i] + (W.hGas(i, T + 0.02) - W.hGas(i, T - 0.02)) / 0.04); }
      }
      b.v[i] = v[i]; b.HV += v[i] * hG[i];
    }
    return s;
  }
  const states = (u, slopes) => Array.from({ length: N }, (_, j) => stage(j, u, slopes));

  // ---- flows out of a stage besides those to its neighbours, as shares of its liquid and vapour
  const liquidDraw = s => (s.j === 0 && vl ? s.r * s.L : UJ[s.j] * cL[s.j] + sU[s.j] * s.L + (free[s.j]?.phase === "liquid" ? s.r * F : 0));
  const vapourDraw = s => WJ[s.j] + sW[s.j] * s.V + (free[s.j]?.phase === "vapour" ? s.r * F : 0);
  const sent = s => 1 + (liquidDraw(s) + Upa[s.j]) / s.L, sentV = s => 1 + vapourDraw(s) / s.V;
  /** What pumparound q brings to its stage from the state s of the stage it leaves: { R, H }. */
  const brought = (q, s) => { const R = rateOf(q); return { R, H: q.return_T_K != null ? R / s.L * enthalpyAt(s, q.return_T_K) : R * s.HL / s.L + q.Q_W * paScale }; };
  const enthalpyAt = (s, T) => { const e = W.evaluate(T, s.l.map((x, i) => (x > 0 && i !== iw && W.roles[i].dissolves && vol[i] ? Math.max(x, DILUTE * s.l[iw] * M_WATER) : x)), { slopes: "T" }); return s.l.reduce((a, x, i) => a + (x > 0 ? x * e.h[i] : 0), 0); };

  // ---- specifications, as functions of the stages they read: { stages, of(S) }
  const Dof = s => (vl ? s.V + liquidDraw(s) : s.V), drawOf = (d, s) => (d.phase === "liquid" ? liquidDraw(s) : vapourDraw(s)), dyn = inp.draws.filter(d => d.free || d.share != null);
  const leaves = S => inp.Fnet - sum(dyn.map(d => drawOf(d, S[d.stage])));
  const flowOf = (t, S) => ({ reflux: () => S[0].L / cL[0], distillate: () => Dof(S[0]), vapour_distillate: () => S[0].V, bottoms: () => S[N - 1].L / cL[N - 1], boilup: () => S[N - 1].V, feed: () => F, side_draw: () => drawOf(inp.draws[t.draw], S[inp.draws[t.draw].stage]) / (inp.draws[t.draw].phase === "liquid" ? cL[inp.draws[t.draw].stage] : 1) })[t.flow]();
  /** A product's flows with the components of the flowsheet, for a purity or a recovery. Only the volatile ones and those written the same way can be asked for. */
  function productFlows(s, S) {
    const q = S[s.src], of = s.product === "bottoms" ? q.l : s.product === "vapour_distillate" ? q.v : s.product === "distillate" ? (vl ? q.l.map(a => a * q.r) : q.v) : null;
    if (of) return of;
    const d = inp.draws[s.draw], R = drawOf(d, q), a = d.phase === "liquid" ? q.l : q.v, t = d.phase === "liquid" ? q.L : q.V;
    return a.map(x => x * R / t);
  }
  const placeOf = i => { const k = W.ids.indexOf(user.ids[i]); if (k < 0) throw fail("NOT_AVAILABLE", `Column: a specification on ${user.names[i]} is not possible here, because its ions leave as a gas and as another salt. Ask for the gas instead.`); return k; };
  function productValue(s, S) {
    if (s.target === "temperature") return Math.log(S[s.src].T / s.value);
    if (s.target === "flow_ratio") return Math.log(flowOf(s.numerator, S) / flowOf(s.denominator, S) / s.value);
    const a = productFlows(s, S), i = placeOf(s.i), mw = s.basis === "mass" ? s.MW : null, tiny = 1e-300, at = Math.max(a[i], tiny) * (mw ? mw[s.i] : 1);
    if (s.target === "component_ratio") return Math.log(at / (Math.max(a[placeOf(s.k)], tiny) * (mw ? mw[s.k] : 1)) / s.value);
    if (s.target === "recovery") return Math.log(a[i] / (s.value * sum(fJ.map(r => r[s.i]))));
    if (s.target === "component_flow") return Math.log((mw ? at / 1000 : at) / s.value);
    return Math.log(at / (mw ? W.ids.reduce((t, id, k) => t + a[k] * componentRecord(id, ions.userData).MW, 0) : sum(a) / (liquidProduct(s) ? cL[s.src] : 1)) / s.value);
  }
  const liquidProduct = s => s.product === "bottoms" || (s.product === "distillate" && vl) || (s.product === "side_draw" && inp.draws[s.draw].phase === "liquid");
  const readers = s => (s.kind === "product_spec" ? s.srcs : null);
  /** The row of an end's specification: { read: [stages], of(S) }; null for a duty (its energy balance stays). */
  function endRow(e) {
    const s = slot[e], j = e === 0 ? 0 : N - 1, own = [j];
    switch (s.kind) {
      case "product_spec": return { read: readers(s).length ? readers(s) : own, of: S => productValue(s, S) };
      case "reflux_rate": return { read: own, of: S => Math.log(S[j].L / cL[j] / s.value) };
      case "reflux_ratio": return { read: own, of: S => Math.log(S[j].L / cL[j] / (s.value * (vl ? liquidDraw(S[j]) / cL[j] : S[j].V))) };
      case "boilup_ratio": return { read: own, of: S => Math.log(S[j].V / (s.value * S[j].L / cL[j])) };
      case "distillate_rate": case "bottoms_rate": {
        // written in other components the moles that leave are not those that came in: each product by its own flow
        if (!work.same) return s.kind === "distillate_rate" ? { read: [0], of: S => (Dof(S[0]) - s.value) / F } : { read: [N - 1], of: S => (S[N - 1].L / cL[N - 1] - s.value) / F };
        const top = (s.kind === "distillate_rate") === (e === 0), read = [...new Set([j, ...(top ? [] : dyn.map(d => d.stage))])];
        return { read, of: S => ((e === 0 ? Dof(S[j]) : S[j].L) - (top ? s.value : leaves(S) - s.value)) / F };
      }
      default: return null;
    }
  }
  const extraRow = j => (j === 0 && vl
    ? { read: [0], of: S => { const q = S[0]; return cs.kind === "T_K" ? (q.T - cs.value) / 100 : cs.kind === "vapour_rate" ? (q.V - cs.value) / F : (q.V - cs.value * (q.V + liquidDraw(q))) / F; } }
    : free[j] ? { read: readers(inp.drawSlot[j]), of: S => productValue(inp.drawSlot[j], S) } : null);
  const ends = Array.from({ length: N }, (_, j) => (j === 0 && hasCondenser ? endRow(0) : j === N - 1 && hasReboiler ? endRow(1) : null)), extras = ends.map((_, j) => extraRow(j));
  const dutyOf = j => { const s = j === 0 && hasCondenser ? slot[0] : j === N - 1 && hasReboiler ? slot[1] : null; return s?.kind === "condenser_duty" ? -s.value : s?.kind === "reboiler_duty" ? s.value : 0; };

  // ---- residuals and their matrix. hold: { w, l, H } of an earlier point in time, or null
  function energy(j, S, hold) {
    const s = S[j];
    let e = HF[j] + dutyOf(j) - s.HL * sent(s) - (j === 0 && total ? s.V / s.L * s.HL : s.HV * sentV(s));
    if (j > 0) e += S[j - 1].HL;
    if (j < N - 1) e += S[j + 1].HV;
    for (const q of inp.pumparounds) if (q.to === j) e += brought(q, S[q.from]).H;
    if (hold) e += hold.w * (hold.H[j] - s.HL);
    return e;
  }
  const scaleOf = (j, S) => H_SCALE * Math.max(S[j].V, S[j + 1]?.V ?? 0, 1e-2 * F);
  const inflow = (i, j, S, hold) => FLOOR + f[j][i] + (j > 0 ? S[j - 1].l[i] : 0) + (j < N - 1 ? S[j + 1].v[i] : 0) + (hold ? hold.w * hold.l[j][i] : 0) + sum(inp.pumparounds.filter(q => q.to === j).map(q => rateOf(q) * S[q.from].l[i] / S[q.from].L));
  const outflow = (i, s, hold) => s.l[i] * (sent(s) + (hold ? hold.w : 0)) + s.v[i] * sentV(s);
  function residuals(S, hold) {
    const r = new Float64Array(nv);
    for (let j = 0; j < N; j++) {
      const o = j * m, s = S[j];
      for (let i = 0; i < n; i++) if (s.l[i] > 0) r[o + i] = Math.log(outflow(i, s, hold) / inflow(i, j, S, hold));
      r[o + nT] = ends[j] ? ends[j].of(S) : energy(j, S, hold) / scaleOf(j, S);
      r[o + nV] = Math.log(s.p);
      if (extras[j]) r[o + nX] = extras[j].of(S);
    }
    return r;
  }
  /** The right-hand side of the matrix below: as the residuals, but the material balances as (out - in) / (out + in): for traces they are straight lines in l itself. */
  function rightHand(S, hold, r) {
    const b = Float64Array.from(r, v => -v);
    for (let j = 0; j < N; j++) for (let i = 0; i < n; i++) if (S[j].l[i] > 0) { const a = outflow(i, S[j], hold), c = inflow(i, j, S, hold); b[j * m + i] = (c - a) / (a + c); }
    return b;
  }
  /** The state S[j] moved a little along unknown c: only for rows that are functions of whole stages. */
  const moved = (s, c, h) => { const d = s.d[c], q = { ...s, T: s.T + h * d.T, V: s.V + h * d.V, L: s.L + h * d.L, HL: s.HL + h * d.HL, HV: s.HV + h * d.HV, r: s.r + h * d.r, l: s.l.slice(), v: s.v.map((x, i) => x + h * d.v[i]) }; if (d.l !== null) q.l[d.l] *= 1 + h; return q; };
  let bw = 2 * m - 1;
  for (let j = 0; j < N; j++) for (const row of [ends[j], extras[j]]) if (row) for (const q of row.read) bw = Math.max(bw, (Math.abs(q - j) + 1) * m);
  for (const q of inp.pumparounds) bw = Math.max(bw, (Math.abs(q.to - q.from) + 1) * m);
  function matrix(S, hold) {
    const B = band.bandMatrix(nv, bw, bw), put = (r, c, v) => { if (v) B.a[band.bandAt(B, r, c)] += v; };
    for (let j = 0; j < N; j++) {
      const o = j * m, s = S[j], eScale = scaleOf(j, S), gone = liquidDraw(s) + Upa[j], goneV = vapourDraw(s);
      const pas = inp.pumparounds.filter(q => q.to === j), D = s.l.map((x, i) => (x > 0 ? outflow(i, s, hold) + inflow(i, j, S, hold) : 1));
      for (let i = 0; i < n; i++) if (!(s.l[i] > 0)) put(o + i, o + i, 1);
      if (!extra(j)) put(o + nX, o + nX, 1);
      // this stage's own unknowns
      for (let c = 0; c < m; c++) {
        const d = s.d[c];
        if (!d || (c === nX && !extra(j))) continue;
        const dU = (j === 0 && vl ? d.r * s.L + s.r * d.L : sU[j] * d.L + (free[j]?.phase === "liquid" ? d.r * F : 0)), dW = sW[j] * d.V + (free[j]?.phase === "vapour" ? d.r * F : 0);
        const kL = sent(s) + (hold ? hold.w : 0), kV = sentV(s), dkL = dU / s.L - gone / s.L ** 2 * d.L, dkV = dW / s.V - goneV / s.V ** 2 * d.V;
        for (let i = 0; i < n; i++) if (s.l[i] > 0) put(o + i, o + c, ((d.l === i ? s.l[i] * kL : 0) + s.l[i] * dkL + d.v[i] * kV + s.v[i] * dkV) / D[i]);
        put(o + nV, o + c, d.p / s.p);
        if (!ends[j]) {
          const top = j === 0 && total ? (s.V / s.L) : 0;
          put(o + nT, o + c, -(d.HL * (kL + top) + s.HL * dkL + (j === 0 && total ? s.HL * (d.V / s.L - s.V / s.L ** 2 * d.L) : d.HV * kV + s.HV * dkV)) / eScale);
        }
      }
      // the neighbours'
      for (const [q, up] of [[j - 1, true], [j + 1, false]]) {
        const t = S[q];
        if (!t) continue;
        for (let c = 0; c < m; c++) {
          const d = t.d[c];
          if (!d) continue;
          if (up) { if (d.l !== null && s.l[d.l] > 0) put(o + d.l, q * m + c, -t.l[d.l] / D[d.l]); } else for (let i = 0; i < n; i++) if (s.l[i] > 0 && d.v[i]) put(o + i, q * m + c, -d.v[i] / D[i]);
          if (!ends[j]) put(o + nT, q * m + c, (up ? d.HL : d.HV) / eScale);
        }
      }
      // a pumparound's stage
      for (const q of pas) {
        const t = S[q.from], R = rateOf(q);
        for (let c = 0; c < m; c++) {
          const d = t.d[c];
          if (!d) continue;
          for (let i = 0; i < n; i++) if (s.l[i] > 0) put(o + i, q.from * m + c, -R * ((d.l === i ? t.l[i] : 0) / t.L - t.l[i] * d.L / t.L ** 2) / D[i]);
          if (!ends[j]) put(o + nT, q.from * m + c, (q.return_T_K == null ? R * (d.HL / t.L - t.HL * d.L / t.L ** 2) : (brought(q, moved(t, c, 1e-5)).H - brought(q, moved(t, c, -1e-5)).H) / 2e-5) / eScale);
        }
      }
      for (const [row, at] of [[ends[j], nT], [extras[j], nX]]) if (row) for (const q of row.read) for (let c = 0; c < m; c++) {
        if (!S[q].d[c]) continue;
        const one = h => { const Q = S.slice(); Q[q] = moved(S[q], c, h); return row.of(Q); };
        put(o + at, q * m + c, (one(1e-6) - one(-1e-6)) / 2e-6);
      }
    }
    return B;
  }

  /**
   * A straight line from below the point where the caustic is used up ends far above it, and the pressure of the gas jumps by decades. So no pressure may pass three
   * times the largest one that the gas has now anywhere, or comes in with: the amount is then the one that gives this pressure (bisection between old and new).
   */
  const reacts = W.ids.map((_, i) => i).filter(i => i !== iw && vol[i] && W.roles[i].dissolves && feedAll[i] > 0);
  const comesWith = W.ids.map((_, i) => Math.max(0, ...inp.feeds.map(x => (Number.isFinite(x.q) && x.q < 0.5 ? P * work.to(x.flows)[i] / sum(work.to(x.flows)) : 0))));
  function tame(u, w, S) {
    if (!reacts.length) return;
    const top = reacts.map(i => Math.log(3 * Math.max(comesWith[i], 1e-12 * P, ...S.map(s => (s.lnp[i] === null ? 0 : Math.exp(s.lnp[i]))))));
    for (let j = 0; j < N; j++) {
      const o = j * m, l = new Array(n).fill(0);
      for (let i = 0; i < n; i++) if (here[i][j]) l[i] = Math.exp(w[o + i]);
      const lnpOf = i => { const e = attempt(() => W.evaluate(w[o + nT], l.map((x, k) => (reacts.includes(k) ? Math.max(x, DILUTE * l[iw] * M_WATER) : x)), { memory: memoryP[j] })); return e ? e.lnp[i] : Infinity; };
      reacts.forEach((i, q) => {
        if (!(w[o + i] > u[o + i]) || l[i] < 1e-9 * l[iw] || lnpOf(i) <= top[q]) return;
        let lo = u[o + i], hi = w[o + i];
        for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; l[i] = Math.exp(mid); if (lnpOf(i) > top[q]) hi = mid; else lo = mid; }
        w[o + i] = lo; l[i] = Math.exp(lo);
      });
    }
  }

  /**
   * Traces that do not fit their neighbours yet (after a large step elsewhere): their balances alone, with K = v / l of now. That system is a chain with one
   * positive answer over any number of decades. Newton's step alone can fail there: the pressure of a strong acid rises with the square of its amount, and a
   * balance between two stages then has a slope of the wrong sign.
   */
  function settleTraces(u, S, r, hold) {
    for (let pass = 0; pass < 5; pass++) {
      let moved = 0;
      for (const i of reacts) {
        const on = S.map((s, j) => s.l[i] > 0 && s.l[i] < 1e-6 * s.l[iw] * M_WATER);
        if (!S.some((s, j) => on[j] && Math.abs(r[j * m + i]) > 1)) continue;
        if (!moved) u = Float64Array.from(u);
        const a = new Array(N).fill(0), b = new Array(N).fill(1), c = new Array(N).fill(0), d = S.map(s => s.l[i]);   // of the ratio to the amounts of now: no number is out of range
        S.forEach((s, j) => {
          if (!on[j]) { d[j] = 1; return; }
          const scale = outflow(i, s, hold), up = j > 0 ? S[j - 1].l[i] : 0, low = j < N - 1 ? S[j + 1].v[i] : 0, rest = inflow(i, j, S, hold) - up - low;
          a[j] = -up / scale; c[j] = -low / scale; d[j] = Math.max(0, rest) / scale;
        });
        const x = chain(a, b, c, d);
        x.forEach((v, j) => {
          if (!on[j] || !(v > 0)) return;
          const to = Math.min(u[j * m + i] + Math.log(v), Math.log(2e-6 * S[j].l[iw] * M_WATER));
          moved = Math.max(moved, Math.abs(to - u[j * m + i])); u[j * m + i] = to;
        });
      }
      if (!moved) break;
      const next = attempt(() => states(u, true));
      if (!next) break;
      S = next; r = residuals(S, hold);
      if (moved < 0.5) break;
    }
    return { u, S, r };
  }
  /** A chain a_j x_j-1 + x_j + c_j x_j+1 = d_j with a, c <= 0 and d >= 0, without subtraction of like numbers (elimination from the top; every term is positive). */
  function chain(a, b, c, d) {
    const q = new Array(N), e = new Array(N), x = new Array(N);
    for (let j = 0; j < N; j++) { const t = b[j] + (j ? a[j] * q[j - 1] : 0); q[j] = -c[j] / (t > 1e-14 ? t : 1e-14); e[j] = (d[j] - (j ? a[j] * e[j - 1] : 0)) / (t > 1e-14 ? t : 1e-14); }
    for (let j = N - 1; j >= 0; j--) x[j] = e[j] + (j < N - 1 ? q[j] * x[j + 1] : 0);
    return x;
  }

  // ---- Newton's method
  let iterations = 0;
  // far from the answer the logarithm of a trace can be off by a hundred: it must not hide the rest
  const size = r => { let s = 0; r.forEach((x, k) => { const a = k % m < n ? 2 * Math.tanh(Math.abs(x) / 2) : Math.min(Math.abs(x), 1 + Math.log(1 + Math.abs(x))); s += a * a; }); return Math.sqrt(s); };
  /** What the line search looks at: the material balances against the feed of the component. A trace that is still off by decades must not stop the front below it. */
  const merit = (S, r, hold) => { let s = 0; for (let j = 0; j < N; j++) { const o = j * m; for (let i = 0; i < n; i++) if (S[j].l[i] > 0) { const a = outflow(i, S[j], hold), c = inflow(i, j, S, hold), x = 2 * (a - c) / (a + c + 0.2 * feedAll[i]); s += x * x; } for (let c = n; c < m; c++) { const a = Math.abs(r[o + c]), x = Math.min(a, 1 + Math.log(1 + a)); s += x * x; } } return Math.sqrt(s); };
  const attempt = (g, no = null) => { try { return g(); } catch (e) { if (!isCheptaError(e) || e.code === "OUT_OF_TIME") throw e; return no; } };
  /** From u; → { ok, u, S, r, why }. tol: the size of the residuals that is enough. */
  function newton(u0, hold, { maxIt, tol, patience = Infinity }) {
    let u = Float64Array.from(u0), why = null, stalls = 0;
    let S = attempt(() => states(u, true));
    if (!S) return { ok: false, u, S: null, why: "its start is outside the range of the ion model" };
    let r = residuals(S, hold);
    ({ u, S, r } = settleTraces(u, S, r, hold));
    let f0 = size(r), g0 = merit(S, r, hold);
    const seen = [g0];
    for (let it = 0; ; it++) {
      checkTime();
      if (!Number.isFinite(f0)) return { ok: false, u, S, r, why: "a flow became zero" };
      if (f0 < tol) return { ok: true, u, S, r };
      if (it >= maxIt) return { ok: false, u, S, r, why: why ?? `${maxIt} iterations were not enough` };
      if (it > patience + 6 && g0 > 0.5 * seen[it - patience]) return { ok: false, u, S, r, why: `the residual fell too slowly (${seen[it - patience].toPrecision(2)} to ${g0.toPrecision(2)} in ${patience} iterations)` };
      iterations += 1;
      const du = band.bandSolve(matrix(S, hold), rightHand(S, hold, r));
      if (!du) return { ok: false, u, S, r, why: "the matrix is singular" };
      let lam = 1;
      for (let j = 0; j < N; j++) {
        const o = j * m;
        lam = Math.min(lam, 25 / Math.abs(du[o + nT]), 1.5 / Math.abs(du[o + nV]));
        const d = du[o + iw];
        lam = Math.min(lam, d > 0 ? 2 / d : 0.7 / Math.abs(d));
      }
      let best = null;
      for (let half = 0, valid = 0; half < 9 && valid < 3; half++, lam /= 2) {   // three real trials, then the best of them: a front may have to pass a hill
        const w = u.map((v, k) => {
          const c = k % m, j = (k - c) / m, x = c < n ? v + Math.log(Math.max(1 + lam * du[k], 0.05 * Math.exp(-2 * Math.max(0, r[k])))) : v + lam * du[k];
          if (c === nT) return Math.min(T_MAX - 1e-6, Math.max(T_MIN + 1e-6, x));
          if (c === nX) return extra(j) ? Math.max(x, 0.1 * v) : v;
          if (c >= n || c === iw) return x;
          // the other amounts one by one: what the balance asks for, not above what the liquid could be
          return Math.min(x, Math.max(v + 1, u[j * m + iw] - 0.8));
        });
        const Sw = attempt(() => { tame(u, w, S); return states(w, true); });
        if (!Sw) continue;
        const rw = residuals(Sw, hold), fw = size(rw), gw = merit(Sw, rw, hold);
        if (!Number.isFinite(fw)) continue;
        valid += 1;
        if (!best || gw < best.gw) best = { w, Sw, rw, fw, gw };
        if (g0 < 1e-3 && fw < f0) { best = { w, Sw, rw, fw, gw }; break; }   // only traces are left
        if (gw < Math.max(...seen.slice(-10)) * (1 - 1e-3 * lam)) { best = { w, Sw, rw, fw, gw }; break; }
        // near the answer rounding is all that is left
        if (f0 < 1e-7) break;
      }
      if (!best) return { ok: false, u, S, r, why: "every trial step left the range of the ion model" };
      if (!(best.fw < f0) && !(best.gw < g0)) { if (f0 < 1e2 * tol && f0 < 1e-7) return { ok: true, u, S, r }; if (++stalls > 5) return { ok: false, u, S, r, why: "the residual stopped falling" }; } else stalls = 0;
      u = best.w; S = best.Sw; r = best.rw; f0 = best.fw; g0 = best.gw;
      const q = settleTraces(u, S, r, hold);
      if (q.S !== S) { ({ u, S, r } = q); f0 = size(r); g0 = merit(S, r, hold); }
      seen.push(g0);
    }
  }

  // ---- the starts
  const TOL = 1e-10, tried = [], limit = Number.isFinite(cap) ? cap : 40;
  const clampT = T => Math.min(T_MAX - 1, Math.max(T_MIN + 1, T));
  /** The column filled with its liquid feeds: compositions from the feeds above each stage, the vapour from constant flows. */
  function filled() {
    const u = new Float64Array(nv), q = inp.feeds.map(x => (Number.isFinite(x.q) ? Math.min(1, Math.max(0, x.q)) : 1));
    const gas = new Array(N).fill(0), liq = new Array(N).fill(0);
    inp.feeds.forEach((x, k) => { const a = sum(work.to(x.flows)); gas[x.stage] += (1 - q[k]) * a; liq[x.stage] += q[k] * a; });
    const G = sum(gas), LQ = sum(liq);
    // the boil-up and the reflux from the specifications, roughly
    const spec = k => inp.specs.find(s => s.kind === k)?.value, lam = 42000;
    let D = spec("distillate_rate") ?? (spec("bottoms_rate") != null ? inp.Fnet - spec("bottoms_rate") : null), Vb = 0, L0 = 0;
    if (hasReboiler) {
      const Bn = D != null ? inp.Fnet - D : null;
      if (hasCondenser) {
        D ??= spec("reflux_ratio") && spec("reboiler_duty") ? spec("reboiler_duty") / lam / (1 + spec("reflux_ratio")) : 0.4 * inp.Fnet;
        D = Math.min(0.95 * inp.Fnet, Math.max(0.02 * inp.Fnet, D));
        const R = spec("reflux_ratio") ?? (spec("reflux_rate") ? spec("reflux_rate") / D : null);
        L0 = R != null ? R * D : spec("condenser_duty") ? spec("condenser_duty") / lam - (total ? D : 0) : spec("boilup_ratio") ? spec("boilup_ratio") * (inp.Fnet - D) + G - D : spec("reboiler_duty") ? spec("reboiler_duty") / lam + G - D : 2 * D;
        L0 = Math.max(0.05 * D, L0); Vb = Math.max(0.05 * F, L0 + D - G);
      } else {
        Vb = spec("boilup_ratio") != null ? LQ * spec("boilup_ratio") / (1 + spec("boilup_ratio")) : spec("reboiler_duty") != null ? 0.7 * spec("reboiler_duty") / lam : Bn != null ? LQ - Bn : 0.15 * LQ;
        Vb = Math.min(0.9 * LQ, Math.max(0.01 * LQ, Vb));
      }
    }
    const Ts = inp.feeds.map(x => x.T_K).filter(Number.isFinite), Tf = Ts.length ? sum(Ts) / Ts.length : 330, Tb = 373.15 + 28 * Math.log(P / 101.325);
    const down = new Array(n).fill(0), gasFeed = Array.from({ length: N }, () => new Array(n).fill(0));   // what came in as a liquid from above, as a gas from below
    inp.feeds.forEach((x, k) => { const a = work.to(x.flows); if (q[k] < 0.5) for (let j = 0; j <= x.stage; j++) a.forEach((v, i) => { gasFeed[j][i] += v; }); });
    let Ls = L0;
    for (let j = 0; j < N; j++) {
      const o = j * m;
      inp.feeds.forEach((x, k) => { if (x.stage === j && (q[k] >= 0.5 || hasCondenser)) work.to(x.flows).forEach((v, i) => { down[i] += v; }); });
      Ls += liq[j];
      const wet = hasCondenser || !(down[iw] > 0) ? feedAll : down, at = inp.feeds.findIndex(x => x.stage === j), T0 = hasReboiler ? (hasCondenser ? Tb : Tf + (Tb - Tf) * (0.5 + 0.5 * j / (N - 1))) : at >= 0 && q[at] >= 0.5 && Number.isFinite(inp.feeds[at].T_K) ? inp.feeds[at].T_K : j > 0 ? S0.T : Math.min(Tf, 330);
      const salts = new Array(n).fill(0);
      for (let i = 0; i < n; i++) if (here[i][j] && !vol[i]) salts[i] = Math.max(1e-9 * F, sum(f.slice(0, j + 1).map(x => x[i])) || feedAll[i]);
      const want = Math.max(1e-3 * F, hasReboiler ? (j === N - 1 ? Math.max(0.02 * F, inp.Fnet - (hasCondenser ? D : Vb + G)) : Ls) : Math.max(sum(down), 1e-3 * F)) - sum(salts);
      const water = Math.max(want, sum(salts), 1e-3 * F), l = salts.slice();
      l[iw] = water;
      for (let i = 0; i < n; i++) if (i !== iw && here[i][j] && vol[i]) l[i] = water * (W.roles[i].dissolves && !W.roles[i].light ? Math.min(0.1, Math.max(1e-6, wet[i] / wet[iw])) : 1e-7);
      const s = boiling(l, clampT(T0), gasFeed[j]);
      S0.T = s.T;
      for (let i = 0; i < n; i++) if (here[i][j]) u[o + i] = Math.log(Math.max(s.l[i], 1e-30 * F));
      u[o + nT] = s.T;
      const up = Vb + sum(gas.slice(j));
      u[o + nV] = Math.log(Math.max(1e-3 * F, j === 0 && hasCondenser ? (vl ? 0.5 * D : D) : up));
      u[o + nX] = j === 0 && vl ? Math.max(0.01, 0.5 * D / Math.max(L0, 1e-6 * F)) : free[j] ? Math.max(1e-6, (free[j].rate ?? 0.05 * F) / F) : 1;
    }
    return u;
  }
  const S0 = { T: 298.15 };
  const pressure = (T, l) => attempt(() => { const e = W.evaluate(T, l); return sum(e.lnp.map((v, i) => (v === null || !vol[i] ? 0 : Math.exp(v)))); }, Infinity);
  /** A liquid whose pressures add up to that of the column: with as much of the gas that comes from below as that takes, else at its boiling point. */
  function boiling(l, T, gas) {
    const inert = l.map((_, i) => i).filter(i => i !== iw && gas[i] > 0 && vol[i]), fill = inert.some(i => !W.roles[i].dissolves) ? inert.filter(i => !W.roles[i].dissolves) : sum(inert.map(i => gas[i])) > 0.5 * sum(gas) ? inert : [];
    if (fill.length) {
      const at = x => l.map((v, i) => (fill.includes(i) ? l[iw] * Math.exp(x) * (gas[i] / sum(gas)) : v)), rest = pressure(T, at(-60));
      if (rest < 0.98 * P) {
        let lo = -40, hi = 0;
        if (pressure(T, at(hi)) > P) { for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (pressure(T, at(mid)) > P) hi = mid; else lo = mid; } return { l: at(lo), T }; }
        return { l: at(-7), T };
      }
    }
    let lo = T_MIN + 1, hi = T_MAX - 1;
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (pressure(mid, l) > P) hi = mid; else lo = mid; }
    return { l, T: (lo + hi) / 2 };
  }
  /**
   * Beside an alcohol the column is no longer water with traces: its profile from constant molar flows, the balances of each component solved for all stages together and the
   * boiling points and pressures of the new liquids, in turn (J. C. Wang, G. E. Henke's method; as the engine's own start). u: the filled column.
   */
  function overflow(u) {
    const V = j => Math.exp(u[Math.max(1, j) * m + nV]), D = Math.exp(u[nV]), Ls = [];
    let x = Array.from({ length: N }, (_, j) => Array.from({ length: n }, (__, i) => (here[i][j] ? Math.exp(u[j * m + i]) : 0)));
    x.forEach((l, j) => { Ls.push(j === N - 1 ? inp.Fnet - D : sum(l)); for (let i = 0; i < n; i++) if (vol[i] && here[i][j] && W.roles[i].kind === "solvent") l[i] = Math.max(l[i], sum(l) * feedAll[i] / sum(feedAll)); });
    const T = new Array(N).fill(360);
    for (let k = 0; k < 14; k++) {
      const K = [];
      for (let j = 0; j < N; j++) {
        T[j] = boiling(x[j], T[j], []).T;
        const e = attempt(() => W.evaluate(T[j], x[j])), L = sum(x[j]);
        if (!e) return null;
        K.push(e.lnp.map((v, i) => (v === null || !vol[i] || !(x[j][i] > 0) ? 0 : Math.exp(v) / P / (x[j][i] / L))));
      }
      const next = x.map(() => new Array(n).fill(0));
      for (let i = 0; i < n; i++) {
        // l_(j-1) + v_(j+1) + f_j = l_j (1 + S_j): from the top down, then back up
        const S = Array.from({ length: N }, (_, j) => (j === 0 ? D / Ls[0] : K[j][i] * V(j) / Ls[j])), c = [], d = [];
        if (!vol[i]) S.fill(0);
        for (let j = 0; j < N; j++) { const b = 1 + S[j] - (j ? c[j - 1] : 0); c.push(j < N - 1 ? S[j + 1] / b : 0); d.push((f[j][i] + (j ? d[j - 1] : 0)) / b); }
        for (let j = N - 1; j >= 0; j--) next[j][i] = Math.max(0, d[j] + (j < N - 1 ? c[j] * next[j + 1][i] : 0));
      }
      x = x.map((l, j) => { const L = sum(next[j]), w = k ? 0.6 : 1; return l.map((v, i) => (here[i][j] ? Math.max(1e-30 * F, (1 - w) * v + w * next[j][i] * (vol[i] ? Ls[j] / L : 1)) : 0)); });
    }
    const out = u.slice();
    x.forEach((l, j) => { for (let i = 0; i < n; i++) if (here[i][j]) out[j * m + i] = Math.log(l[i]); out[j * m + nT] = clampT(boiling(l, T[j], []).T); });
    return out;
  }
  /** An earlier answer, in the working components. */
  function from(prev) {
    const u = new Float64Array(nv), tiny = 1e-30 * F;
    prev.forEach((s, j) => {
      const o = j * m, l = work.to(s.l);
      for (let i = 0; i < n; i++) if (here[i][j]) u[o + i] = Math.log(Math.max(l[i], tiny));
      u[o + nT] = clampT(s.T_K);
      u[o + nV] = Math.log(Math.max(s.V_mol_s > 0 ? s.V_mol_s : sum(s.v), 1e-6 * F));
      u[o + nX] = j === 0 && vl ? (s.U_mol_s ?? 0.5 * s.L_mol_s) / s.L_mol_s : free[j] ? Math.max((free[j].phase === "liquid" ? s.U_mol_s : s.W_mol_s) ?? free[j].rate ?? 0.05 * F, 1e-9 * F) / F : 1;
    });
    return u;
  }
  /**
   * The start-up of the column in time: implicit steps, each a Newton solve, that grow until nothing is held back. A front that climbs slowly (CO2 set free by an
   * acid below and taken up again above) is nearly steady all the way, so late steps are solved sharply, and the end is tried again only once the column has moved.
   */
  function startUp(u0, budget) {
    let u = u0, S = attempt(() => states(u, false)), w = 3, steps = 0, failed = 0, left = Infinity;
    if (!S) return { ok: false, why: "its start is outside the range of the ion model" };
    for (; steps < budget; steps++) {
      const hold = { w, l: S.map(s => s.l), H: S.map(s => s.HL) };
      const before = iterations, r = newton(u, hold, { maxIt: 18, tol: w < 0.1 ? 1e-5 : 1e-2 }), took = iterations - before;
      if (!r.ok) { failed += 1; w *= 5; if (w > 1e6 || failed > 25) return { ok: false, u, S: r.S, r: r.r, steps, why: `it could not start (${r.why})` }; continue; }
      u = r.u; S = r.S;
      const now = w < 0.02 ? merit(S, residuals(S, null), null) : Infinity;
      if (now < 0.5 * left || now < 1e-3 || w < 1e-5) {
        left = now;
        const last = newton(u, null, { maxIt: 30, tol: TOL });
        if (last.ok || w < 1e-7) return { ...last, steps: steps + 1 };
      }
      w /= took <= 3 ? 8 : took <= 6 ? 4 : 2;
    }
    return { ok: false, u, S, steps, why: `${budget} steps were not enough${failed ? `, ${failed} of them repeated` : ""}` };
  }

  const failed = [];   // the last states of the attempts, for the message
  let answer = null, name = null;
  const run = (label, g) => { if (answer) return; const before = iterations, r = g(); tried.push(`${label} (${iterations - before} iterations${r.ok ? "" : `: ${r.why}`})`); if (r.ok) { answer = r; name = label; } else if (r.S) failed.push(r.S); };
  if (start) { const u = from(start); run("Newton's method from the previous answer", () => newton(u, null, { maxIt: quick ? Math.min(15, limit) : limit, tol: TOL })); if (!answer && !quick) run("the start-up of the column in time, from the previous answer", () => startUp(u, 40)); }
  if (!answer && !startOnly) {
    const u = filled();
    if (total && hasReboiler && feedAll.some((v, i) => v > 0 && W.roles[i].kind === "solvent")) {
      const guess = overflow(u);
      if (guess) { run("Newton's method from a profile with constant molar flows", () => newton(guess, null, { maxIt: limit, tol: TOL, patience: 8 })); if (cap === Infinity) run("the start-up of the column in time from that profile", () => startUp(guess, 60)); }
    }
    run("Newton's method from the column filled with its feeds", () => newton(u, null, { maxIt: limit, tol: TOL, patience: 8 }));
    if (cap === Infinity) run("the start-up of the column in time", () => startUp(u, 120));
  }
  if (!answer) return { answer: null, tried, iterations, last: failed };

  // ---- the answer, with the components of the flowsheet
  let S = answer.S, r = answer.r;
  const nu = user.n, list = user.ids.map(id => W.ids.indexOf(id)), { settle, polish } = wholeComponents(user);
  const gasOf = s => list.map((k, i) => (k >= 0 && (user.volatile[i] || (s.j === 0 && total)) ? s.v[k] : 0));
  const natural = !inp.pumparounds.length && !inp.draws.length && !vl;
  function inFlowsheet() {
    const top = gasOf(S[0]), sofar = new Array(nu).fill(0);
    return S.map((s, j) => {
      for (let i = 0; i < nu; i++) sofar[i] += fJ[j][i];
      if (work.same) return { s, l: list.map(k => s.l[k]) };
      // what the balance around the stages above says, or the feed's own writing; then nothing below zero
      const guess = natural && !(total && !hasReboiler) ? sofar.map((v, i) => v + (j < N - 1 ? gasOf(S[j + 1])[i] : 0) - top[i]) : sofar.map(v => v * s.L / Math.max(sum(sofar), 1e-300));
      return { s, l: written(guess, s.l, j === N - 1 || (j === 0 && total) || vl || inp.draws.some(d => d.stage === j)) };
    });
  }
  let P1 = inFlowsheet();
  const inMoles = inp.draws.map(d => d.stage).concat(inp.pumparounds.map(q => q.from), hasReboiler ? [N - 1] : [], hasCondenser ? [0] : []);
  for (let k = 0; !work.same && k < 12; k++) {
    const now = P1.map(({ s, l }) => s.L / sum(l));
    if (inMoles.every(j => Math.abs(now[j] / cL[j] - 1) < 1e-11)) break;
    now.forEach((c, j) => { cL[j] = c; });
    setPumparounds();
    const again = newton(from(P1.map(({ s, l }) => ({ l, T_K: s.T, V_mol_s: s.V, U_mol_s: liquidDraw(s), W_mol_s: vapourDraw(s), L_mol_s: s.L }))), null, { maxIt: 30, tol: TOL });
    if (!again.ok) throw fail("NO_CONVERGENCE", `Column: the column was solved, but not with its flows in moles of the flowsheet's components (${again.why}). What to do: give the duty of the reboiler, or the flow of the gas.`);
    S = again.S; r = again.r; P1 = inFlowsheet();
  }
  /**
   * Amounts of the flowsheet's components nearest to `guess` that are the liquid `t` of the working ones. A product must be written exactly; on a stage between, what
   * cannot be written (a little NaOH in a soda solution that has lost CO2) is left out of the list, while its pH and pressures are those of the real liquid.
   */
  function written(guess, t, exact) {
    const scale = sum(t), have = work.to(guess), miss = t.map((v, k) => (v - have[k]) / scale), B = work.B;
    // the smallest change that gives what is missing: B' (B B')^-1 miss, for the working components the flowsheet can write
    const rows = B.map((_, k) => k).filter(k => B[k].some(Boolean));
    const A = rows.map(a => rows.map(b => { let q = a === b ? 1e-14 : 0; for (let i = 0; i < nu; i++) q += B[a][i] * B[b][i]; return q; })), y = solveSmall(A, rows.map(k => miss[k]));
    const g = guess.map((v, i) => v / scale + (y ? rows.reduce((a, k, q) => a + B[k][i] * y[q], 0) : 0)).map(v => (Math.abs(v) < 1e-15 ? 0 : v));
    const l = settle(g) ?? (exact ? null : g.map(v => Math.max(v, 0)));
    if (!l) {
      const extra = W.ids.filter(id => !user.ids.includes(id)).map(id => componentRecord(id, ions.userData).name), short = user.names.filter((_, i) => g[i] < -1e-12);
      throw fail("BAD_INPUT", `Column: the liquid that leaves cannot be written with the components of the flowsheet: the gas took more ${short.join(" and ") || "gas"} with it than these salts can give. What to do: add ${extra.join(" and ") || "the salt that is left"} to the components; the flow in the feed can be zero.`);
    }
    return polish(l, g).map(v => v * scale);
  }
  const out = P1.map(({ s, l }) => {
    const j = s.j, v = gasOf(s), L = sum(l), V = sum(v), x = l.map(a => a / L), y = v.map(a => a / V), U = liquidDraw(s) * L / s.L;
    const K = list.map((k, i) => (k >= 0 && s.lnp[k] !== null && x[i] > 0 ? Math.exp(s.lnp[k] - lnP) / x[i] : 0));
    return { l, v, T: s.T, L, V, x, y, K, hL: s.HL / L, hV: j === 0 && total ? null : s.HV / V, r: s.r, U, W: vapourDraw(s), Upa: Upa[j], xd: null, Kr: null, Kd: null, hD: null, aqueous: aqueousOf(s) };
  });
  function aqueousOf({ liquid: e }) {
    const q = e.solution, ids = e.solver.sys.species;
    return { pH: q && !tooMuchAlcohol(W, e.l) ? q.pH : null, ionic_strength_mol_kg: q?.ionicStrength ?? 0, water_activity: Math.exp(e.lnaw), ions: Object.fromEntries(ids.map((id, i) => [id, q?.molality[i] ?? 0]).filter(([, v]) => v > 1e-19)) };
  }
  const material = Math.max(...S.flatMap((s, j) => s.l.map((x, i) => (x > 0 ? Math.abs(outflow(i, s, null) - inflow(i, j, S, null)) : 0)))), relative = Math.max(...S.flatMap((s, j) => s.l.map((x, i) => (x > 0 ? Math.abs(r[j * m + i]) : 0))));
  const residual = { material, equilibrium: 0, summation: Math.max(...S.map(s => Math.abs(s.p - 1))), energy: Math.max(...S.map((s, j) => (ends[j] ? 0 : Math.abs(energy(j, S, null))))), specifications: Math.max(0, ...S.map((_, j) => Math.max(ends[j] ? Math.abs(r[j * m + nT]) : 0, extras[j] ? Math.abs(r[j * m + nX]) : 0))), material_relative: relative };
  return { answer: out, tried, iterations, start: name, residuals: residual };
}
function solveSmall(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (!(Math.abs(A[p][c]) > 1e-13)) return null;
    [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]];
    for (let i = c + 1; i < n; i++) { const q = A[i][c] / A[c][c]; for (let k = c; k < n; k++) A[i][k] -= q * A[c][k]; b[i] -= q * b[c]; }
  }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; }
  return b;
}
