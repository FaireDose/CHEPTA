/**
 * Streams (layer 3; proposal 0006, step 1; roadmap A5).
 *
 * A stream is the state of one flow: temperature, pressure, component molar flows, the
 * phases it splits into and its enthalpy flow. It is always the result of a flash with a
 * property package (a `system`, proposal 0001), so the phase split and the enthalpy are
 * consistent with the model:
 *
 *   CHEPTA.stream(sys, { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 351, P_kPa: 101.325 })
 *   CHEPTA.stream(sys, { flow_kmol_h, P_kPa, H_kW })     // given enthalpy flow (P-H flash)
 *   CHEPTA.stream(sys, { flow_kmol_h, P_kPa, S_kW_K })   // given entropy flow (P-S flash)
 *   CHEPTA.stream(sys, { flow_kmol_h, P_kPa, VF })       // given vapour fraction
 *   CHEPTA.stream(sys, { flow_kmol_h, T_K, VF })
 *
 * Flows are given per component as an object (names, ids, formulas or CAS numbers, as
 * system() takes them; components left out have zero flow) or as an array in the system's
 * order; `flow_kg_h` gives mass flows instead (converted with the molar masses of the
 * component records). A stream with zero total flow is allowed (an empty purge, a closed
 * outlet): it carries T and P but no phases, and its enthalpy flow is 0.
 *
 * Units: K, kPa, kmol/h, kg/h, kW. The enthalpy reference is that of the flash: each
 * component as an ideal gas at 298.15 K (h = 0). Conversions to °C, bar, t/h are done by the
 * interface. The stream holds no thermodynamics of its own; every number comes from
 * sys.flash (src/equilibrium/flash.js) and the component records.
 */
import { fail } from "../util/errors.js";
import { componentRecord, findComponent, isElectrolyte } from "../thermo/components.js";
import { pure } from "../thermo/pure.js";

/** kW per (J/mol × kmol/h): 1000 mol/kmol over 3600 s/h, over 1000 W/kW. */
const KW_PER = 1 / 3600;

const finite = (v, what) => {
  const x = Number(v);
  if (!Number.isFinite(x)) throw fail("BAD_INPUT", `stream: ${what} must be a number (got ${JSON.stringify(v)}).`);
  return x;
};

// (a salt has no pure liquid, so pure() refuses it)
const massOf = id => (isElectrolyte(id) ? componentRecord(id).MW : pure(id).MW);
/** Molar masses of the system's components, g/mol (= kg/kmol); the system carries them (with the user's own
 *  components, proposal 0012). */
export const molarMasses = sys => (sys.MW ? sys.MW.slice() : sys.ids.map(massOf));
// the molar masses of every stream built here, by stream (a stream's components may be the user's own, which pure()
// alone cannot find)
const streamMW = new WeakMap();
const remember = (st, MW) => { streamMW.set(st, MW); return st; };

/**
 * Component flows of a stream specification as an array in the system's order, kmol/h.
 * @param {object} sys
 * @param {object|number[]} flows   by component (any name system() accepts) or in system order
 * @param {"kmol/h"|"kg/h"} [unit="kmol/h"]
 */
export function componentFlows(sys, flows, unit = "kmol/h") {
  const n = sys.n, out = new Array(n).fill(0);
  const what = unit === "kg/h" ? "flow_kg_h" : "flow_kmol_h";
  if (Array.isArray(flows)) {
    if (flows.length !== n) throw fail("BAD_INPUT", `stream: ${what} has ${flows.length} values; the system has ${n} components (${sys.ids.join(", ")}).`);
    flows.forEach((v, i) => { out[i] = finite(v, `${what}[${i}]`); });
  } else if (flows && typeof flows === "object") {
    for (const [key, v] of Object.entries(flows)) {
      let id;
      try { id = findComponent(key, sys.userData); } catch (e) { throw fail("BAD_INPUT", `stream: ${what}: ${e.message}`); }
      const i = sys.ids.indexOf(id);
      if (i < 0) throw fail("BAD_INPUT", `stream: ${what}: ${key} is not a component of this system (${sys.ids.join(", ")}).`);
      out[i] += finite(v, `${what}.${key}`);
    }
  } else {
    throw fail("BAD_INPUT", `stream: give the flows as ${what}: { component: value } or an array of ${n} values.`);
  }
  out.forEach((v, i) => { if (v < 0) throw fail("BAD_INPUT", `stream: the flow of ${sys.names[i]} is negative (${v}).`); });
  if (unit === "kg/h") { const MW = molarMasses(sys); return out.map((v, i) => v / MW[i]); }
  return out;
}

/**
 * A stream: the flash of the given flows at the given conditions.
 * @param {object} sys   a system (property package)
 * @param {object} spec  flow_kmol_h or flow_kg_h, and two of T_K, P_kPa, H_kW, S_kW_K, VF
 *   (T_K + P_kPa, P_kPa + H_kW, P_kPa + S_kW_K, P_kPa + VF or T_K + VF; S_kW_K is the entropy flow in kW/K, release 0.6.4);
 *   `id` and `name` are kept
 * @returns {object} frozen stream (see the file header); throws a CheptaError naming the problem
 */
export function stream(sys, spec = {}) {
  if (!sys || typeof sys.flash !== "function") throw fail("BAD_INPUT", "stream: the first argument must be a system, e.g. CHEPTA.system({ components, model }).");
  if (!spec || typeof spec !== "object") throw fail("BAD_INPUT", "stream: give a specification such as { flow_kmol_h: { water: 10 }, T_K: 300, P_kPa: 101.325 }.");
  if (spec.flow_kmol_h != null && spec.flow_kg_h != null) throw fail("BAD_INPUT", "stream: give flow_kmol_h or flow_kg_h, not both.");
  const flows = spec.flow_kg_h != null ? componentFlows(sys, spec.flow_kg_h, "kg/h") : componentFlows(sys, spec.flow_kmol_h);
  const has = k => spec[k] !== undefined && spec[k] !== null;
  const keys = ["T_K", "P_kPa", "H_kW", "S_kW_K", "VF"].filter(has);
  const kind = keys.slice().sort().join("+");
  const KINDS = { "P_kPa+T_K": "TP", "H_kW+P_kPa": "PH", "P_kPa+S_kW_K": "PS", "P_kPa+VF": "PVF", "T_K+VF": "TVF" };
  if (!KINDS[kind]) throw fail("BAD_INPUT", `stream: give two of T_K, P_kPa, H_kW, S_kW_K, VF as T_K + P_kPa, P_kPa + H_kW, P_kPa + S_kW_K, P_kPa + VF or T_K + VF (got ${keys.join(", ") || "none"}).`);
  const F = flows.reduce((a, v) => a + v, 0);
  const MW = molarMasses(sys);
  const base = {
    id: spec.id ?? null, name: spec.name ?? null, spec: KINDS[kind],
    components: sys.ids.slice(),
    flow_kmol_h: Object.fromEntries(sys.ids.map((id, i) => [id, flows[i]])),
    flows: flows.slice(), F_kmol_h: F,
    mass_kg_h: flows.reduce((a, v, i) => a + v * MW[i], 0),
  };
  if (!(F > 0)) {
    if (!has("T_K") || !has("P_kPa")) {
      if (has("P_kPa") && has("H_kW") && finite(spec.H_kW, "H_kW") !== 0) throw fail("BAD_INPUT", `stream: a stream without flow cannot carry an enthalpy flow (H_kW = ${spec.H_kW}).`);
      if (has("P_kPa") && has("S_kW_K") && finite(spec.S_kW_K, "S_kW_K") !== 0) throw fail("BAD_INPUT", `stream: a stream without flow cannot carry an entropy flow (S_kW_K = ${spec.S_kW_K}).`);
    }
    return remember(Object.freeze({
      ...base, z: flows.map(() => 0), T_K: has("T_K") ? finite(spec.T_K, "T_K") : null, P_kPa: has("P_kPa") ? finite(spec.P_kPa, "P_kPa") : null,
      VF: null, phases: [], h_J_mol: null, H_kW: 0, MW: null, warnings: ["The stream has no flow."], sources: [],
    }), MW);
  }
  const z = flows.map(v => v / F);
  const fspec = { z };
  if (has("T_K")) fspec.T = finite(spec.T_K, "T_K");
  if (has("P_kPa")) fspec.P = finite(spec.P_kPa, "P_kPa");
  if (has("VF")) fspec.VF = finite(spec.VF, "VF");
  if (has("H_kW")) fspec.H = finite(spec.H_kW, "H_kW") / (F * KW_PER);
  if (has("S_kW_K")) fspec.S = finite(spec.S_kW_K, "S_kW_K") / (F * KW_PER);
  const r = inOwnComponents(sys.flash(fspec));
  if (r.z) {   // a salt that crystallises was made from other salts of the feed: the same atoms, written with the salts that are there
    const now = r.z.map(v => v * r.moles * F), total = now.reduce((a, v) => a + v, 0);
    return finished({ ...base, flow_kmol_h: Object.fromEntries(sys.ids.map((id, i) => [id, now[i]])), flows: now, F_kmol_h: total, mass_kg_h: now.reduce((a, v, i) => a + v * MW[i], 0) }, r, total, r.z);
  }
  return finished(base, r, F, z);

  function finished(base, r, F, z) {
  const phases = r.phases.map(p => Object.freeze({
    type: p.type, ...(p.name ? { name: p.name } : {}), ...(p.label ? { label: p.label } : {}), ...kept(p), fraction: p.fraction, composition: p.composition.slice(), h_J_mol: p.h_J_mol,
    F_kmol_h: F * p.fraction,
    flow_kmol_h: Object.fromEntries(sys.ids.map((id, i) => [id, F * p.fraction * p.composition[i]])),
  }));
  return remember(Object.freeze({
    ...base, z, T_K: r.T, P_kPa: r.P, VF: r.VF, phases,
    h_J_mol: r.H_J_mol, H_kW: r.H_J_mol == null ? null : r.H_J_mol * F * KW_PER,
    MW: z.reduce((a, v, i) => a + v * MW[i], 0),
    warnings: r.warnings ?? [], sources: r.sources ?? [],
  }), MW);
  }
}

/** What a phase carries besides its amount: whether it is a solid in equilibrium, which crystal, the pH of a salt solution. */
const kept = p => ({ ...(p.equilibrium ? { equilibrium: true } : {}), ...(p.crystal ? { crystal: p.crystal } : {}), ...(p.aqueous ? { aqueous: p.aqueous } : {}) });
/**
 * A flash whose mixture was written with other whole components (src/equilibrium/salt-crystals.js: `z`, per mole of the feed): everything per mole of the
 * mixture as it is written now, and `moles`, its moles per mole of the feed (CaCl2 + Na2SO4 is 2 mol, CaSO4 + 2 NaCl is 3).
 */
function inOwnComponents(r) {
  if (!r.z) return r;
  const moles = r.z.reduce((a, v) => a + v, 0);
  return { ...r, moles, z: r.z.map(v => v / moles), VF: r.VF / moles, H_J_mol: r.H_J_mol / moles, phases: r.phases.map(p => ({ ...p, fraction: p.fraction / moles })) };
}

/** Heat duty in kW between two enthalpy flows (out minus in), e.g. of a heater. */
export const dutyKW = (H_in_kW, H_out_kW) => H_out_kW - H_in_kW;

/**
 * The same stream marked with the property method its state belongs to (`method`: { model, vapour, ... }), where that is not the flowsheet's; null: the
 * flowsheet's, no mark. A stream keeps the method of the unit it leaves (src/units/own-method.js; the maintainer, 2026-12-30).
 */
export function withMethod(st, method) {
  if (method == null && st.method === undefined) return st;
  const { method: _was, ...rest } = st;
  const MW = streamMW.get(st), out = Object.freeze(method == null ? rest : { ...rest, method });
  return MW ? remember(out, MW) : out;
}

/** A frozen stream from its parts (the shape stream() returns). */
function build(st, { flows, phases, VF, h_J_mol }) {
  const ids = st.components, F = flows.reduce((a, v) => a + v, 0);
  const MW = streamMW.get(st) ?? ids.map(massOf);
  const base = {
    id: null, name: null, spec: st.spec, components: ids.slice(),
    flow_kmol_h: Object.fromEntries(ids.map((id, i) => [id, flows[i]])), flows: flows.slice(), F_kmol_h: F,
    mass_kg_h: flows.reduce((a, v, i) => a + v * MW[i], 0), T_K: st.T_K, P_kPa: st.P_kPa, ...(st.method ? { method: st.method } : {}),
  };
  if (!(F > 0)) return remember(Object.freeze({ ...base, z: flows.map(() => 0), VF: null, phases: [], h_J_mol: null, H_kW: 0, MW: null, warnings: ["The stream has no flow."], sources: st.sources ?? [] }), MW);
  const z = flows.map(v => v / F);
  return remember(Object.freeze({
    ...base, z, VF, phases: phases.map(p => Object.freeze({
      ...p, composition: p.composition.slice(), F_kmol_h: F * p.fraction,
      flow_kmol_h: Object.fromEntries(ids.map((id, i) => [id, F * p.fraction * p.composition[i]])),
    })),
    h_J_mol, H_kW: h_J_mol == null ? null : h_J_mol * F * KW_PER, MW: z.reduce((a, v, i) => a + v * MW[i], 0),
    warnings: st.warnings ?? [], sources: st.sources ?? [],
  }), MW);
}

/**
 * The same stream at a fraction of its flow: the same T, P, phases and compositions, every
 * flow and the enthalpy flow times `fraction` (a splitter outlet). No flash is needed: the
 * state is intensive.
 */
export function scaleStream(st, fraction) {
  const f = Number(fraction);
  if (!(f >= 0)) throw fail("BAD_INPUT", `scaleStream: the fraction must be zero or positive (got ${fraction}).`);
  return build(st, { flows: st.flows.map(v => v * f), phases: st.phases, VF: st.VF, h_J_mol: st.h_J_mol });
}

/**
 * Several phases of a stream as one stream, e.g. a flash drum's liquid with the inert solid it carries
 * (src/equilibrium/inert-solids.js): picks are [type, k] pairs as for phaseStream; phases the stream does not have are
 * left out. Flows, phases and enthalpy are those of the picked phases, at the stream's T and P.
 */
export function phasesStream(st, picks) {
  const ps = picks.map(([type, k = 0]) => st.phases.filter(q => q.type === type)[k]).filter(p => p && p.fraction > 0);
  if (!ps.length) return build(st, { flows: st.components.map(() => 0), phases: [], VF: null, h_J_mol: null });
  const flows = st.components.map(id => ps.reduce((a, p) => a + p.flow_kmol_h[id], 0));
  const sum = ps.reduce((a, p) => a + p.fraction, 0);
  const phases = ps.map(p => ({ type: p.type, ...(p.crystal ? { name: p.name } : {}), ...kept(p), fraction: p.fraction / sum, composition: p.composition, h_J_mol: p.h_J_mol }));
  return build(st, { flows, phases, VF: phases.filter(p => p.type === "vapour").reduce((a, p) => a + p.fraction, 0),
    h_J_mol: phases.reduce((a, p) => a + p.fraction * p.h_J_mol, 0) });
}

/**
 * One phase of a stream as a stream of its own (a flash drum outlet): its flows,
 * composition and enthalpy, at the stream's T and P. `type` is "vapour" or "liquid"; `k`
 * picks the k-th phase of that type (0: the first liquid, 1: the second). A phase the stream
 * does not have gives a stream without flow.
 */
export function phaseStream(st, type, k = 0) {
  const p = st.phases.filter(q => q.type === type)[k];
  if (!p || !(p.fraction > 0)) return build(st, { flows: st.components.map(() => 0), phases: [], VF: null, h_J_mol: null });
  const flows = st.components.map(id => p.flow_kmol_h[id]);
  return build(st, { flows, phases: [{ type: p.type, ...(p.crystal ? { name: p.name } : {}), ...kept(p), fraction: 1, composition: p.composition, h_J_mol: p.h_J_mol }], VF: type === "vapour" ? 1 : 0, h_J_mol: p.h_J_mol });
}

/**
 * A stream of crystals in equilibrium (proposal 0015, Part I, section 5; contract 1, stream v2): one "solid" phase of
 * the given composition at T and P, with `equilibrium: true`, carrying the enthalpy it is given. The crystallizer
 * (src/units/crystallizer.js) makes it with the solid's enthalpy rule, h_solid(T) = h_liquid(T) − ΔH_fus, the labelled
 * approximation of the maintainer's answer 3 (2026-10-29), consistent with the solid-liquid model (ΔCp of fusion 0).
 * No flash is done: the property package knows no solid in equilibrium, so a block that would recalculate the stream
 * refuses it (runUnit; only a Product takes it).
 * @param {object} sys
 * @param {{flow_kmol_h:number[], T_K:number, P_kPa:number, h_J_mol:number, id?:string}} spec
 */
export function crystalStream(sys, { flow_kmol_h, T_K, P_kPa, h_J_mol, id = null }) {
  const flows = componentFlows(sys, flow_kmol_h);
  const F = flows.reduce((a, v) => a + v, 0);
  if (!(F > 0)) return stream(sys, { flow_kmol_h: flows, T_K, P_kPa, id });
  const MW = molarMasses(sys), z = flows.map(v => v / F);
  return remember(Object.freeze({
    id, name: null, spec: "solid", components: sys.ids.slice(),
    flow_kmol_h: Object.fromEntries(sys.ids.map((c, i) => [c, flows[i]])), flows, F_kmol_h: F,
    mass_kg_h: flows.reduce((a, v, i) => a + v * MW[i], 0), z, T_K, P_kPa, VF: 0,
    phases: [Object.freeze({ type: "solid", equilibrium: true, fraction: 1, composition: z.slice(), h_J_mol, F_kmol_h: F,
      flow_kmol_h: Object.fromEntries(sys.ids.map((c, i) => [c, flows[i]])) })],
    h_J_mol, H_kW: h_J_mol * F * KW_PER, MW: z.reduce((a, v, i) => a + v * MW[i], 0),
    warnings: ["Crystals in equilibrium: the solid's enthalpy is the liquid's minus the enthalpy of fusion (a labelled approximation)."], sources: [],
  }), MW);
}

/** Every solid phase of a stream, as picks for phasesStream: more than one crystal can be there. */
export const solidPicks = st => st.phases.filter(p => p.type === "solid").map((_, k) => ["solid", k]);

/** Does the stream carry crystals in equilibrium (crystalStream)? */
export const hasCrystals = st => !!st?.phases?.some(p => p.type === "solid" && p.equilibrium);

/**
 * Two streams at the same T and P as one, keeping their phases (no flash): a crystallizer's crystals with the mother
 * liquor they carry, a slurry. The flows, the enthalpy flows and the phases add up.
 */
export function joinStreams(a, b) {
  if (!(b.F_kmol_h > 0)) return a;
  if (!(a.F_kmol_h > 0)) return b;
  const F = a.F_kmol_h + b.F_kmol_h;
  const flows = a.flows.map((v, i) => v + b.flows[i]);
  const phases = [...a.phases.map(p => ({ ...p, fraction: p.fraction * a.F_kmol_h / F })), ...b.phases.map(p => ({ ...p, fraction: p.fraction * b.F_kmol_h / F }))]
    .map(({ F_kmol_h: _F, flow_kmol_h: _f, ...p }) => p);
  const VF = phases.filter(p => p.type === "vapour").reduce((s, p) => s + p.fraction, 0);
  return build(a, { flows, phases, VF, h_J_mol: ((a.H_kW ?? 0) + (b.H_kW ?? 0)) / (F * KW_PER) });
}
