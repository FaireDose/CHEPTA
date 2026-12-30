/**
 * The Crystallizer block for salts in water (proposal 0035, step E8): the feed is brought to the crystallizer's temperature, or a given amount of water is
 * boiled off, and the crystals that are then in equilibrium with the solution leave. Which crystals these are (with or without water, one salt or several) is
 * the answer of the flash (src/equilibrium/salt-crystals.js), not an input; `solute` names the salt whose yield is reported.
 *
 *   cooling       T_K, P_kPa (default: the feed's)
 *   evaporating   evaporated_kg_h with P_kPa (the temperature is the boiling point of the saturated solution) or T_K (the pressure is its vapour pressure)
 *
 * The duty is what leaves minus what enters. It holds the heat of crystallising, because the crystals and the ions have one enthalpy (docs/models/electrolytes.md, Heat).
 * Not calculated: crystal size and growth, how far a real solution stays oversaturated, the liquid on the crystals (give slurry_liquid_kg_per_kg).
 * Units: K, kPa, kmol/h, kg/h, kW.
 */
import { fail } from "../util/errors.js";
import { componentRecord } from "../thermo/components.js";
import { stream, phaseStream, phasesStream, solidPicks, molarMasses, scaleStream, joinStreams } from "../stream/stream.js";

const fmt = v => +Number(v).toPrecision(4);

/** The flows evaporated to E kg/h of vapour: the vapour fraction is searched, because the vapour can hold more than water. */
function evaporated(sys, flows, given, E, MW) {
  const F = flows.reduce((a, v) => a + v, 0), water = flows[sys.ids.indexOf("water")];
  let V = E / MW[sys.ids.indexOf("water")], all = null;
  for (let k = 0; k < 30; k++) {
    if (!(V < water + flows.reduce((a, v, i) => a + (sys.nonvolatile[i] || sys.ids[i] === "water" ? 0 : v), 0))) break;
    all = stream(sys, { flow_kmol_h: flows, ...given, VF: V / F });
    const v = phaseStream(all, "vapour"), off = v.mass_kg_h / E - 1;
    if (Math.abs(off) < 1e-11) return all;
    V /= 1 + off;
  }
  if (all) throw fail("NO_CONVERGENCE", `Crystallizer: no vapour of ${fmt(E)} kg/h was found.`);
  throw fail("OUT_OF_RANGE", `Crystallizer: ${fmt(E)} kg/h of vapour is more than the water of the feed (${fmt(water * MW[sys.ids.indexOf("water")])} kg/h).`);
}

/** kmol/h of salt i that the ions of the feed could make, or null when one of its ions comes from a molecule (CO3-2 from CO2). */
function possible(sys, flows, i) {
  const ions = k => componentRecord(sys.ids[k], sys.userData).ions ?? {}, need = Object.entries(ions(i));
  const all = need.map(([s, nu]) => flows.reduce((a, v, k) => a + v * (ions(k)[s] ?? 0), 0) / nu);
  return all.some(v => !(v > 0)) ? null : Math.min(...all);
}

/** The unit's answer; the arguments are those the Crystallizer has prepared: spec.i the salt, T_K, P_kPa, evaporated_kg_h, carry. */
export function solveSalts({ sys, ins, flows, Hin, spec, outletCount }) {
  const MW = molarMasses(sys), i = spec.i, name = sys.names[i], E = spec.evaporated_kg_h ?? 0, notes = [], warnings = [];
  if (E > 0 && outletCount != null && outletCount < 3) throw fail("BAD_INPUT", "Crystallizer: an evaporative crystallizer sends its vapour out of the vapour outlet: connect it (to a condenser or a product).");
  const P = spec.P_kPa ?? Math.min(...ins.filter(s => s.F_kmol_h > 0).map(s => s.P_kPa));
  const all = E > 0 ? evaporated(sys, flows, spec.T_K != null ? { T_K: spec.T_K } : { P_kPa: spec.P_kPa }, E, MW) : stream(sys, { flow_kmol_h: flows, T_K: spec.T_K, P_kPa: P });
  const T = all.T_K, none = () => stream(sys, { flow_kmol_h: new Array(sys.n).fill(0), T_K: T, P_kPa: all.P_kPa });
  if (!(E > 0) && all.VF > 1e-9) throw fail("BAD_INPUT", `Crystallizer: at ${fmt(T - 273.15)} °C and ${fmt(P)} kPa the solution would boil (vapour fraction ${fmt(all.VF)}); raise the pressure, or give the water evaporated (an evaporative crystallizer).`);
  if (!all.phases.some(p => p.type === "liquid")) notes.push("No solution is left: all of the salt is in the crystals.");
  // every crystal: its own mass, and the dry salt in it
  const own = all.phases.filter(p => p.type === "solid" && p.fraction > 0).map(p => ({ crystal: p.crystal, name: p.name, kmol_h: p.F_kmol_h * p.composition.reduce((a, x, k) => a + (sys.ids[k] === "water" ? 0 : x), 0),
    kg_h: p.F_kmol_h * p.composition.reduce((a, x, k) => a + x * MW[k], 0), water_kg_h: p.F_kmol_h * p.composition[sys.ids.indexOf("water")] * MW[sys.ids.indexOf("water")], solute_kmol_h: p.F_kmol_h * p.composition[i] }));
  let crystals = phasesStream(all, solidPicks(all)), liquor = phaseStream(all, "liquid"), carried = 0;
  if (!(crystals.F_kmol_h > 0)) crystals = none();
  if (!(liquor.F_kmol_h > 0)) liquor = none();
  const mother = liquor, L = all.phases.find(p => p.type === "liquid"), kg = L ? L.composition[sys.ids.indexOf("water")] * MW[sys.ids.indexOf("water")] / 1000 : 0;
  const ratio = L ? sys.aqueous(T, L.composition).saturation?.[0] : null;
  if (!own.length) notes.push(`Nothing crystallises at ${fmt(T - 273.15)} °C: the solution is not saturated${ratio ? ` (nearest: ${ratio.crystal}, at ${fmt(100 * ratio.ratio)} % of its solubility product)` : ""}.`);
  if (E > 0) notes.push(`Evaporating: ${fmt(E)} kg/h of vapour leaves at ${fmt(T - 273.15)} °C and ${fmt(all.P_kPa)} kPa, the boiling point of the solution that is left.`);
  else if (spec.P_kPa == null) notes.push("Cooling: the outlets at the feed's pressure.");
  const others = own.filter(c => !(c.solute_kmol_h > 0));
  if (others.length) warnings.push({ code: "SECOND_SOLID", message: `${others.map(c => `${fmt(c.kg_h)} kg/h of ${c.crystal}`).join(", ")} crystallise${others.length > 1 ? "" : "s"} too and leave${others.length > 1 ? "" : "s"} with the crystals: they are not pure ${name}.`, remedy: "Evaporate less, or work at another temperature, so that only one salt is saturated." });
  if (spec.carry > 0 && crystals.F_kmol_h > 0) {
    carried = spec.carry * crystals.mass_kg_h;
    if (carried > mother.mass_kg_h * (1 + 1e-12)) throw fail("BAD_INPUT", `Crystallizer: the slurry would carry ${fmt(carried)} kg/h of mother liquor, more than there is (${fmt(mother.mass_kg_h)} kg/h). Give less liquid per kg of crystals, or a higher solids fraction.`);
    const share = Math.min(1, carried / mother.mass_kg_h);
    crystals = joinStreams(crystals, scaleStream(mother, share));
    liquor = scaleStream(mother, 1 - share);
    notes.push(`The crystals leave as a slurry with ${fmt(carried)} kg/h of mother liquor (${fmt(spec.carry)} kg per kg of crystals; solids ${fmt(100 / (1 + spec.carry))} % by mass); the rest of the mother liquor leaves clear.`);
  }
  const vapour = E > 0 ? phaseStream(all, "vapour") : none();
  const outlets = { crystals, liquor, vapour }, Hout = Object.values(outlets).reduce((a, s) => a + (s.H_kW ?? 0), 0);
  const made = own.reduce((a, c) => a + c.solute_kmol_h, 0), total = own.reduce((a, c) => a + c.kg_h, 0);
  // what could crystallise: the salt itself, or, where its ions came with other salts (caustic and acid), as much as the scarcer ion allows
  const other = Math.abs(all.flows[i] - flows[i]) > 1e-9 * all.F_kmol_h, fed = other ? possible(sys, flows, i) ?? all.flows[i] : flows[i], dissolved = Math.max(0, fed - made);
  if (other && own.length) notes.push(`${name} forms here from other salts, acids or bases of the feed; the yield is counted from ${fmt(fed)} kmol/h, the most that their ions can give.`);
  if (own.length) notes.push(`In equilibrium with the solution left: ${own.map(c => `${fmt(c.kg_h)} kg/h of ${c.crystal}${c.water_kg_h > 0 ? ` (${fmt(c.kg_h - c.water_kg_h)} kg/h of it dry salt)` : ""}`).join(", ")}. A real crystallizer stays a little oversaturated and gives somewhat less.`);
  return {
    outlets, duty_kW: Hout - Hin, notes, warnings,
    state: { solute: sys.ids[i], mode: E > 0 ? "evaporative" : "cooling", T_K: T, P_kPa: all.P_kPa, yield: fed > 0 ? made / fed : 0, crystals_kmol_h: made, crystals_kg_h: total, slurry_liquid_kg_h: carried,
      crystals: own.map(({ solute_kmol_h: _, ...c }) => c), solubility_x: L ? dissolved / L.F_kmol_h : null, solubility_mol_kg: L ? dissolved / (L.F_kmol_h * kg) : null, solubility_mass_fraction: L ? dissolved * MW[i] / mother.mass_kg_h : null,
      evaporated_kg_h: E, route: "solubility constants of salts", h_solid_rule: "heat of dissolving and heat capacity of the crystal" },
  };
}
