/**
 * The property methods "PITZER" and "ENRTL" of a system (proposal 0035, steps E4 and E11): water with salts, strong acids and bases, dissolved gases and organic
 * acids, in streams, flashes and flowsheets. It has the same methods as every other system, for whole components; the ions are found inside
 * the liquid (src/thermo/electrolyte/liquid.js), the phases by src/equilibrium/ion-flash.js. The ion model itself is chosen in
 * src/thermo/electrolyte/model.js; nothing here depends on Pitzer's equations.
 *
 * It accepts every component of a flowsheet, also those it cannot describe: a stream that really carries one is refused
 * (src/thermo/method-scope.js), so a salt section can stand beside units in NRTL or Peng–Robinson.
 */
import { ionLiquid, ION_GASES } from "../thermo/electrolyte/liquid.js";
import { M_WATER } from "../thermo/electrolyte/water.js";
import { HEAT_NOT_COMPARED, NO_HEAT } from "../thermo/electrolyte/enthalpy.js";
import pitzerData from "../data/pitzer.json" with { type: "json" };
import { isIon, species as speciesRecord } from "../thermo/electrolyte/ions.js";
import { componentRecord, findComponent } from "../thermo/components.js";
import { cannotDescribe, METHOD_SCOPE } from "../thermo/method-scope.js";
import { checkUserData, userDataUsed } from "../thermo/user-data.js";
import { sourceEntry } from "../thermo/library.js";
import { idealGasEntropy } from "../thermo/enthalpy.js";
import { STRONG_IDS, HEAT_ONLY, DILUTE_FIRST, strongFlash, strongHeat, strongPart } from "../thermo/electrolyte/strong.js";
import { createSystem } from "../thermo/system.js";
import { flash as moleculeFlash } from "./flash.js";
import { ionFlash } from "./ion-flash.js";
import { reactingWater } from "./reacting-water.js";
import { saltAlone, saltsOf, shownProperties, solutionProperties } from "../thermo/electrolyte/solution.js";
import { crystalFor, crystalGaps, CRYSTAL_MARGIN_K } from "../thermo/electrolyte/crystals.js";
import { pairOrigin, PH_CONVENTION, NO_SOLIDS } from "./ph.js";
import { alcoholOf, LIMIT, NO_PH, tooMuchAlcohol } from "../thermo/electrolyte/alcohols.js";
import { splitsIn } from "./ion-split.js";
import { fail, failRange } from "../util/errors.js";
import { checkComposition, checkPressure, checkTemperature } from "../util/inputs.js";
import { collectExtrapolations, strictRanges } from "../util/ranges.js";

const R = 8.314462618, P0 = 101.325;
/** Has the ion data a number for how ions act on this neutral species (salting out)? */
const actedOn = s => pitzerData.lambda.some(l => l.species.includes(s) && l.species.some(q => isIon(q)));
const CRYSTALS_LOOKED_FOR = "Crystals of the salts are looked for (saturation: 1 is saturated); those CHEPTA has no solubility for are named in a warning";
const P_IDEAL_kPa = 1000;   // above this an ideal-gas vapour is named in a warning
const percent = v => `${+(100 * v).toPrecision(3)} mol %`;
const kPa = v => `${+v.toPrecision(3)} kPa`;

export function createIonSystem(cfg) {
  if (!Array.isArray(cfg.components) || cfg.components.length < 1) throw fail("BAD_INPUT", "Give at least one component.");
  if (cfg.vapour != null && String(cfg.vapour).toLowerCase() !== "ideal") throw fail("NOT_AVAILABLE", `The method for salts in water has an ideal-gas vapour for now; use vapour: "ideal" (got "${cfg.vapour}").`);
  if (cfg.mixing != null) throw fail("BAD_INPUT", "mixing is a rule of the equations of state (PR, SRK); the method for salts in water has none.");
  const MODEL = String(cfg.model ?? "PITZER").toUpperCase(), scope = METHOD_SCOPE[MODEL], ION_METHOD = scope.label;
  const ud = checkUserData(cfg.userData), ids = cfg.components.map(k => findComponent(k, ud)), n = ids.length;
  if (new Set(ids).size !== n) throw fail("BAD_INPUT", "A component appears twice.");
  if (!ids.includes("water")) throw fail("BAD_INPUT", "The method for salts in water (model \"PITZER\" or \"ENRTL\") needs water among the components.");
  const comps = ids.map(id => componentRecord(id, ud)), names = comps.map(c => c.name), MW = comps.map(c => c.MW);
  const electrolyte = comps.map(c => c.class === "electrolyte");
  const liq = ionLiquid(ids, ud, MODEL), { iw, roles, volatile } = liq;
  const base = { ids, names, electrolyte };
  // the salts that may crystallise: all, or those of the flowsheet's list of solids ([]: none)
  const listed = cfg.solids == null ? null : (Array.isArray(cfg.solids) ? cfg.solids : [cfg.solids]).map(k => findComponent(k, ud));
  // (a list with molecules only is meant for the activity models of the flowsheet: it does not switch the salts off)
  const salts = listed?.filter(id => electrolyte[ids.indexOf(id)]), solids = listed?.length && !salts.length ? null : salts ?? null;
  for (const id of listed ?? []) if (!ids.includes(id)) throw fail("BAD_INPUT", `solids: ${id} is not a component of this system (${ids.join(", ")}).`);
  const some = (z, i) => z[i] > 0;

  /** Before a flash: is there something this method has no model for? */
  function check(z) {
    const no = cannotDescribe(MODEL, base, z);
    if (no) throw fail("NOT_AVAILABLE", `${ION_METHOD}: ${no.reason}. What to do: ${no.remedy}.`, { component: no.id });
  }
  const pressure = P => (P > P_IDEAL_kPa ? [`The vapour is taken as an ideal gas; at ${kPa(P)} that is an estimate (carbon dioxide at 10 bar and 25 °C: about 5 % off).`] : []);

  /** Gases that ions could form, but that the stream does not name: ignored while they are little, else refused. */
  function unnamedGases(e, P, two, v = []) {
    const gases = liq.unnamed(e).filter(g => g.p > 1e-5 * P && !(v[ids.indexOf(g.id)] > 0)), named = e.lnp.reduce((a, v) => a + (v === null ? 0 : Math.exp(v)), 0);
    const all = gases.reduce((a, g) => a + g.p, 0);
    if (!gases.length || (!two && named + all <= P)) return [];
    const list = gases.map(g => `${g.name} (${kPa(g.p)})`).join(", "), how = { "carbon-dioxide": "2 NaHCO3 as Na2CO3 + CO2 + H2O", ammonia: "(NH4)2SO4 as 2 NH3 + H2SO4", "hydrogen-chloride": "NaCl + HNO3 as NaNO3 + HCl", "nitric-acid": "NaNO3 + HCl as NaCl + HNO3" };
    if (all > 1e-3 * P) {
      const g = gases.reduce((a, b) => (b.p > a.p ? b : a));
      throw fail("NOT_AVAILABLE", `${ION_METHOD}: this liquid would give off ${list} at a total pressure of ${kPa(P)}, but the stream does not list ${gases.length > 1 ? "them" : "it"} as a component, so it could not leave. What to do: write the feed with that gas as a component, with the same atoms${how[g.id] ? `, for example ${how[g.id]}` : ""}.`, { gases });
    }
    return [`${ION_METHOD}: ${list} would leave with the vapour too, but the stream does not list ${gases.length > 1 ? "them" : "it"} as a component; that is left out.`];
  }

  /** The liquid of an answer: may it be used, what to say about it, and its short description. */
  check.liquid = (c, x) => {
    const e = c.e?.l === c.l && c.e.T === c.T ? c.e : liq.evaluate(c.T, c.l), warnings = [], { sys } = e.solver, r = e.solution;
    // molecules other than water and the gases, in the liquid: those the ion data do not know, and organic acids and bases that did not split
    const kg = e.kg * (r?.water_kg ?? 1);
    let organic = 0; const who = [];
    ids.forEach((id, i) => {
      if (!some(x, i) || i === iw || roles[i].light || roles[i].kind === "solvent") return;
      const m = roles[i].kind === "other" ? c.l[i] / kg : roles[i].organic ? r.molality[sys.species.findIndex(s => speciesRecord(s).component === id)] : 0;
      if (m > 1e-6) { organic += m; who.push(i); }
      if (roles[i].psat && e.lnp[i] !== null && m > 0 && Math.exp(e.lnp[i]) > roles[i].psat(c.T)) {
        throw fail("PHASE_SPLIT", `${ION_METHOD}: more ${names[i]} than the water can hold: a second liquid would form. Two liquids with salts are not calculated yet (proposal 0035, step E11). Take ${names[i]} out before this unit.`);
      }
    });
    // an alcohol above the pressure of its own pure liquid would be a liquid of its own: also where it all went into the vapour and little is left here
    const out = ids.findIndex((_, i) => roles[i].kind === "solvent" && c.l[i] > 0 && e.lnp[i] !== null && Math.exp(e.lnp[i]) > roles[i].psat(c.T) * (1 + 1e-9));
    const beyond = (salt, who) => failRange("OUT_OF_RANGE", `${ION_METHOD}: the method would split this liquid into two, but ${salt} is known as one liquid at every composition: so much salt beside so little ${who} is beyond its numbers. What to do: less salt in this unit, or take the ${who} out before it.`);
    if (out >= 0) {
      const who = names[out].toLowerCase(), salt = r && sys.model.oneLiquid?.(r.molality);
      if (salt) throw beyond(salt, who);
      throw fail("PHASE_SPLIT", `${ION_METHOD}: so much salt drives the ${who} out as a liquid of its own. Two liquids with salts are not calculated yet. What to do: less salt in this unit, or take the ${who} out before it.`);
    }
    const alcohols = ids.map((_, i) => i).filter(i => roles[i].kind === "solvent" && some(x, i)), spirit = alcohols.reduce((a, i) => a + x[i], 0), y = spirit / (spirit + x[iw]);   // y: mole fraction of the alcohols beside the water
    const share = organic / (organic + 1 / M_WATER + (spirit ? spirit * c.l.reduce((a, b) => a + b, 0) / kg : 0));
    if (share > scope.other_max * (1 + 1e-9)) {
      throw failRange("OUT_OF_RANGE", `${ION_METHOD}: the liquid holds ${percent(share)} of ${who.map(i => names[i]).join(", ")} as molecules (counted against the water); at most ${percent(scope.other_max)} is allowed, because the method does not know how salts act on ${who.length > 1 ? "them" : "it"}.`);
    }
    if (who.some(i => roles[i].kind === "other") && r) warnings.push(`${ION_METHOD}: ${who.filter(i => roles[i].kind === "other").map(i => names[i]).join(", ")}: taken as in pure water. That the salt drives it out is not calculated: ${scope.other_error}.`);
    for (const i of who) warnings.push(...(roles[i].notes?.() ?? []));
    if (r) warnings.push(...sys.check(r).map(w => w.message));
    // hardly any alcohol in the liquid, but much of it over it: a state of the strong salt alone
    const over = Math.max(0, ...ids.map((_, i) => (roles[i].kind === "solvent" && c.l[i] > 0 && e.lnp[i] !== null ? Math.exp(e.lnp[i]) / roles[i].psat(c.T) : 0)));
    if (r && over > 0.05 && y <= LIMIT.trace && r.ionicStrength > 1e-3) {
      const salt = sys.model.oneLiquid?.(r.molality);
      if (salt && r.ionicStrength > 9) throw beyond(salt, names[ids.findIndex((_, i) => roles[i].kind === "solvent" && c.l[i] > 0)].toLowerCase());
    }
    if (r && y > LIMIT.trace) warnings.push(...withAlcohol(e, r, alcohols, y, beyond));
    // gases: too strong for "infinitely dilute", or no numbers for how the ions act on them
    const salty = r && r.ionicStrength > 0.5 ? [] : null;
    ids.forEach((id, i) => {
      const g = ION_GASES[id];
      if (!some(x, i) || e.lnp[i] === null || !r || roles[i].kind !== "gas") return;
      const q = roles[i].strong ? -1 : sys.species.findIndex(s => speciesRecord(s).component === id), m = q < 0 ? 0 : r.molality[q];
      if (g?.max_mol_kg && m > g.max_mol_kg) throw failRange("OUT_OF_RANGE", `${ION_METHOD}: ${m.toFixed(1)} mol/kg of dissolved ${names[i]}; at most ${g.max_mol_kg} mol/kg is allowed (${g.strong}). Use Peng–Robinson with the MHV1 rule or NRTL for strong ${names[i].toLowerCase()} in water without salts.`);
      if (g?.warn_mol_kg && m > g.warn_mol_kg) warnings.push(`${ION_METHOD}: ${m.toFixed(1)} mol/kg of dissolved ${names[i]}: ${g.strong}.`);
      if (MODEL === "ENRTL" && id === "nitric-acid" && r.ionicStrength > 4) warnings.push(`${ION_METHOD}: the pressure of HNO3 over strong acid is 15 % off measured values on average, up to 30 % at 35 to 50 % by mass and boiling heat; the pressure of water 8 %.`);
      if (MODEL === "PITZER" && g?.hot && r.ionicStrength > 4 && c.T > (id === "nitric-acid" ? 308.15 : 333.15)) warnings.push(`${ION_METHOD}: ${g.hot}.`);
      if (salty && m > 1e-3 && !actedOn(sys.species[q])) salty.push(names[i]);
    });
    if (salty?.length) warnings.push(`${ION_METHOD}: how the salt drives ${salty.join(", ")} out of the water is not in the ion data, so ${salty.length > 1 ? "their pressures come" : "its pressure comes"} out too low. Measured for ammonia: 1.6 times the calculated one over 2.5 mol/kg NaOH, 2 to 3 times over 7 mol/kg.`);
    warnings.push(...unnamedGases(e, c.P, c.type === null, c.v), ...(c.type === null ? pressure(c.P) : []));
    warnings.push(...collectExtrapolations(() => liq.notes(c.T, c.l)).extrapolations.map(q => q.message));
    if (!r) return { warnings, aqueous: null };
    warnings.push(...crystalNotes(e, c));
    for (const id of new Set(ids.flatMap((_, i) => (some(x, i) ? liq.standard(i).unknown : [])))) warnings.push(`${NO_HEAT(id)}.`);
    const bare = sys.model.pairs(r.molality).filter(p => p.main && p.tier && !p.heat).map(p => p.ions.join(" with "));
    if (bare.length) warnings.push(`${HEAT_NOT_COMPARED(bare)}.`);
    const p = x.some((v, i) => v > 0 && electrolyte[i]) ? solutionProperties(saltsOf(liq, e, ud), c.T) : null;
    return { warnings, aqueous: { pH: y > LIMIT.trace ? null : r.pH, ...(y > LIMIT.trace ? { pH_note: NO_PH } : {}), ionic_strength_mol_kg: r.ionicStrength, water_activity: Math.exp(e.lnaw), ...(p ? shownProperties(p) : {}) } };
  };
  /** What an alcohol as a solvent beside the water changes: weak acids, bases and gases are only an estimate, there is no pH, and the liquid may split. */
  function withAlcohol(e, r, alcohols, y, beyond) {
    const who = alcohols.map(i => names[i].toLowerCase()).join(" and "), { sys } = e.solver, sp = sys.species, kg = 1 + sp.reduce((a, s, q) => a + (alcoholOf(s) ? r.molality[q] * speciesRecord(s).MW / 1000 : 0), 0);
    const weak = sp.filter((s, q) => sys.charge[q] === 0 && !alcoholOf(s) && r.molality[q] / kg > 1e-3).map(s => speciesRecord(s).name);
    if (weak.length && y > LIMIT.weak) throw failRange("OUT_OF_RANGE", `${ION_METHOD}: ${weak.join(", ")} beside ${percent(y)} of ${who}: how weak acids, bases and gases dissolve and split there is not in the data; up to ${percent(LIMIT.weak)} they are taken as in water, as an estimate. What to do: take the ${who} or the ${weak[0]} out before this unit.`);
    const split = r.ionicStrength > 1e-3 ? splitsIn(sys, r) : 1, wrong = split > 1 ? sys.model.oneLiquid(r.molality) : null;
    if (split > (wrong ? 1.02 : 1)) {   // a salt measured as one liquid stays one when the trial is less than 10 % better: near dry ethanol with little CaCl2
      if (wrong) throw beyond(wrong, who);
      throw fail("PHASE_SPLIT", `${ION_METHOD}: this liquid would split into two, one rich in salt and one rich in ${who}. Two liquids with salts are not calculated yet. What to do: less salt or less ${who} in this unit, or split it by hand with a measured composition.`);
    }
    const cold = y > 0.03 && y < 0.97 && r.T_K < 333.15 && alcohols.some(i => ids[i] === "methanol") ? [`${ION_METHOD}: the heat of mixing water with methanol comes from CHEPTA's NRTL pair, which was fitted to boiling points: at 0 to 42 °C it is 0.8 to 1.0 kJ/mol too high on average, so a mixer of cold water and methanol comes out up to 15 °C too cold.`] : [];
    return [...cold, ...(weak.length ? [`${ION_METHOD}: ${weak.join(", ")} beside ${percent(y)} of ${who} is taken as in water without it: an estimate.`] : [])];
  }
  /** The crystals of an answer: are they used outside the temperatures of their measured solubilities, or only an estimate? */
  check.crystals = (c, e) => {
    const out = [];
    c.list.forEach((k, q) => {
      if (!(c.c[q] > 0)) return;
      const { rec } = k, [lo, hi] = rec.T_K, beyond = c.e?.solution && c.e.solver.sys.model.crystalBeyond?.(rec.ions, c.e.solution.molality);
      if (beyond) throw failRange("OUT_OF_RANGE", `${ION_METHOD}: how much ${rec.name.toLowerCase()} dissolves ${beyond}. What to do: less alcohol in this unit, or take the salt out before it.`);
      if (c.T < lo - 5 || c.T > hi + 5) {
        const text = `${ION_METHOD}: the solubility of ${rec.id} was compared with measured values from ${(lo - 273.15).toFixed(0)} to ${(hi - 273.15).toFixed(0)} °C; at ${(c.T - 273.15).toFixed(1)} °C it is an extrapolation`;
        if (strictRanges()) throw failRange("OUT_OF_RANGE", `${text}, and the strict range mode refuses it.`);
        if (c.T < lo - CRYSTAL_MARGIN_K || c.T > hi + CRYSTAL_MARGIN_K) throw failRange("OUT_OF_RANGE", `${text}; more than ${CRYSTAL_MARGIN_K} °C away it is refused.`);
        out.push(`${text}.`);
      }
      const b = crystalFor(rec, liq.model).beside, sp = b && e ? e.solver.sys.species.indexOf(b.ion) : -1;
      if (sp >= 0 && e.solution.molality[sp] > b.above_mol_kg) out.push(`${ION_METHOD}: the solubility of ${rec.id} ${b.text}.`);
      if (rec.tier === "estimate") out.push(`${ION_METHOD}: the solubility of ${rec.name.toLowerCase()} is an estimate. ${rec.source}.`);
    });
    return out;
  };
  const isSolid = (id, T) => { if (!id) return false; const q = componentRecord(id, ud); return q.fusion?.Tm_K > T || (q.fusion?.available === false && q.class === "nonvolatile"); };
  /** What to say about solids next to a solution. */
  function crystalNotes(e, c) {
    if (!tools.crystals) return [`${NO_SOLIDS}.`];
    const r = e.solution, sp = e.solver.sys.species, { unlisted } = tools.crystals.kit(c.l);
    const out = crystalGaps(sp, s => r.molality[sp.indexOf(s)] ?? 0, !!c.list?.some((k, q) => c.c[q] > 0)).map(t => `${t}.`);
    if (tooMuchAlcohol(liq, e.l)) for (const k of tools.crystals.outOfPlace(e, c.l)) out.push(`${ION_METHOD}: which crystal of ${k.rec.name.replace(/ with .*$/, "").toLowerCase()} would form here beside an alcohol is not in the data, so it stays dissolved.`);
    // acids that are solids when pure: their molecules, set free from a salt by a stronger acid
    const solid = sp.filter((id, q) => r.molality[q] > 0.01 && isSolid(speciesRecord(id).component, c.T)).map(id => componentRecord(speciesRecord(id).component, ud));
    if (solid.length) out.push(`${ION_METHOD}: whether ${solid.map(q => q.name.toLowerCase()).join(", ")} falls out as a solid is not calculated: its measured solubility is that in pure water, not beside a salt. Compare the molality of its molecules with the solubility.`);
    for (const { k, s } of tools.crystals.saturation(e, unlisted).map((x, i) => ({ k: unlisted[i], s: x.value }))) {
      if (s > 1e-6) out.push(`${ION_METHOD}: ${k.rec.id} would fall out here (the solution holds ${Math.exp(s).toPrecision(3)} times its solubility product), but the salt is not a component, so it stays dissolved. What to do: add ${k.rec.salt.replace(/^salt:/, "")} to the components.`);
    }
    return out;
  }
  check.vapour = c => {
    // without water nothing says when a gas condenses: compare with its own vapour pressure
    if (!(c.v[iw] > 0)) ids.forEach((id, i) => {
      const vp = roles[i].psat ?? null;
      if (some(c.v, i) && vp && c.v[i] * c.P > vp(c.T)) throw fail("NOT_AVAILABLE", `${ION_METHOD}: ${names[i]} would condense here, and this method knows no liquid without water. Use NRTL, UNIQUAC, Peng–Robinson or SRK in this unit.`);
    });
    return pressure(c.P);
  };
  const cite = list => [...new Set(list)].map(id => sourceEntry(id)).filter(Boolean);
  check.sources = c => {
    if (!(c.l[iw] > 0) || !c.e?.solution) return [];
    const out = c.e.solver.sys.model.pairs(c.e.solution.molality).filter(p => p.tier).map(p => ({ pair: p.ions, set: MODEL.toLowerCase(), tier: p.tier, source: `src/data/${MODEL.toLowerCase()}.json`, source_ids: p.source_ids ?? [] }));
    ids.forEach((id, i) => { const g = ION_GASES[id]; if (g && some(c.l, i)) out.push({ pair: [names[i], "Water"], set: "gas constant", tier: g.tier, source: g.source, source_ids: g.source_ids }); });
    return out;
  };

  // ---- entropy, from the Gibbs energy as in src/thermo/enthalpy.js: every dissolved species with its own (src/thermo/electrolyte/enthalpy.js)
  const sIG = ids.map((_, i) => idealGasEntropy(T => liq.hGas(i, T)));
  const gIG = (i, T) => liq.hGas(i, T) - T * sIG[i](T);
  function phaseEntropy(type, T, P, x, e0) {
    let g = 0, h = 0;
    if (type === "vapour") x.forEach((y, i) => { if (y > 0) { h += y * liq.hGas(i, T); g += y * (gIG(i, T) + R * T * Math.log(y * P / P0)); } });
    else {
      const e = e0?.h ? e0 : liq.evaluate(T, x, { slopes: "T" }), s = e.solver, total = e.l.reduce((a, b) => a + b, 0);
      h = liq.enthalpy(e) / total;
      x.forEach((v, i) => {
        if (!(v > 0)) return;
        if (e.lnp[i] !== null) g += v * (gIG(i, T) + R * T * (e.lnp[i] - Math.log(P0)));
        else if (roles[i].dissolves) g += v * (liq.standard(i).g(T) + R * T * s.gives[s.list.indexOf(i)].reduce((a, [q, nu]) => a + nu * e.solution.lnActivity[q], 0));
        else g += v * (liq.standard(i).g(T) + R * T * Math.log(v / (x[iw] * M_WATER)));
      });
    }
    return (h - g) / T;
  }

  const tools = {}, ionsOnly = ionFlash(liq, { check, phaseEntropy, solids, tools });
  /** Methanol and ethanol without any water or salt: there are no ions, and the NRTL pair of the two is the method itself. */
  let spirits = null;
  const dryAlcohol = z => Array.isArray(z) && z.length === n && !(z[iw] > 0) && z.some(v => v > 0) && z.every((v, i) => v === 0 || (v > 0 && roles[i].kind === "solvent"));
  const spiritOf = z => { const at = ids.map((_, i) => i).filter(i => roles[i].kind === "solvent"); spirits ??= createSystem({ components: at.map(i => ids[i]), model: "NRTL", userData: ud }); return { at, sys: spirits, z: at.map(i => z[i]), wide: x => ids.map((_, i) => (at.includes(i) ? x[at.indexOf(i)] : 0)) }; };
  function dryFlash(spec, opts) {
    const { sys, z, wide } = spiritOf(checkComposition(spec.z, n, "Feed composition")), r = moleculeFlash(sys, { ...spec, z }, opts);
    return { ...r, phases: r.phases.map(p => ({ ...p, composition: wide(p.composition) })), sources: [] };
  }
  /** Strong acid or caustic alone in water, above the ion model's strength: its heat from a table (src/thermo/electrolyte/strong.js). Every other flash is the ion model's. */
  function flash(spec = {}, opts = {}) {
    if (dryAlcohol(spec?.z)) return dryFlash(spec, opts);
    const z = Array.isArray(spec?.z) && spec.z.length === n && spec.z.every(v => v >= 0 && Number.isFinite(v)) ? spec.z : null, s = z && strongPart(ids, z, MODEL);
    if (!s) try { return ionsOnly(spec, opts); } catch (e) {
      const m = z && e.code === "OUT_OF_RANGE" ? strengthWith(z) : 0;
      if (m > 9) e.message = `Salts in water: this mixture is too strong for the ion model (${names.filter((_, i) => z[i] > 0 && electrolyte[i]).join(", ")}, together ${m === Infinity ? "without water" : `${m.toFixed(0)} mol per kg of water`}). ${STRONG_ALONE}`;
      else if (m > 6) e.message += ` ${STRONG_ALONE}`;
      throw e;
    }
    const has = k => spec[k] !== undefined && spec[k] !== null, given = ["T", "P", "H", "S", "VF"].filter(has).join(","), beyond = s.percent > strongHeat(s.id, MODEL).ion_to_percent;
    const heat = () => {
      const x = checkComposition(z, n), P = checkPressure(spec.P), at = (t, p) => strongFlash(ids, names, x, { T: checkTemperature(t), P: checkPressure(p) }, MODEL);
      const r = strongFlash(ids, names, x, given === "T,P" ? { T: checkTemperature(spec.T), P } : { H: Number(spec.H), P }, MODEL);
      if (opts?.feed) { const f = at(opts.feed.T, opts.feed.P); r.feed = { T: f.T, P: f.P, H_J_mol: f.H_J_mol }; r.duty_J_mol = r.H_J_mol - f.H_J_mol; }
      return r;
    };
    const known = (given === "T,P" || given === "P,H" && Number.isFinite(Number(spec.H))) && !opts?.entropy;
    if (beyond) {
      if (known) return heat();
      if (["T,P", "P,H", "P,S", "P,VF", "T,VF"].includes(given)) throw fail("NOT_AVAILABLE", `${HEAT_ONLY} (${names[s.i]}, ${s.percent.toFixed(1)} % by mass). ${DILUTE_FIRST}, or give a temperature and a pressure.`);
      return ionsOnly(spec, opts);   // it says what is wrong with the specification
    }
    try { return ionsOnly(spec, opts); } catch (e) { if (e.code !== "OUT_OF_RANGE" || !known || strictRanges()) throw e; return heat(); }
  }
  const STRONG_ALONE = "Strong acid or caustic can be a feed only alone in water, with its heat. What to do: add water, or mix the strong feeds one after the other into the water.";
  /** mol of salts, acids and bases per kg of water in a mixture with one of the strong acids and bases; 0 without one. */
  const strengthWith = z => (ids.some((id, i) => z[i] > 0 && STRONG_IDS.includes(id)) ? z.reduce((a, v, i) => a + (electrolyte[i] ? v : 0), 0) / (M_WATER * z[iw]) : 0);
  const point = (spec, incipient) => (z, given) => {
    const r = flash({ z, [spec.given]: given, VF: spec.VF });
    return { [spec.find]: r[spec.find], ...incipient(r, checkComposition(z, n)) };
  };
  const vapourOver = (r, z) => { const p = liq.evaluate(r.T, r.phases.find(q => q.type === "liquid")?.composition ?? z).lnp.map(v => (v === null ? 0 : Math.exp(v))), s = p.reduce((a, b) => a + b, 0); return { y: p.map(v => v / s), warnings: r.warnings }; };

  /** One phase at T and P: the state of the other systems' phase(). */
  function phase(type, T0, Pin, z0, opts = {}) {
    const T = checkTemperature(T0), P = checkPressure(Pin), z = checkComposition(z0, n), kind = type === "vapor" ? "vapour" : type;
    if (kind !== "vapour" && kind !== "liquid") throw fail("BAD_INPUT", `Phase must be "liquid" or "vapour" (got ${JSON.stringify(type)}).`);
    check(z);
    if (kind === "liquid" && dryAlcohol(z)) { const q = spiritOf(z), p = q.sys.phase("liquid", T, P, q.z, opts), lnf = p.lnFugacity ? ids.map((_, i) => (q.at.includes(i) ? p.lnFugacity[q.at.indexOf(i)] : -Infinity)) : null; return { ...p, composition: z, lnFugacity: lnf }; }
    const s = kind === "liquid" ? strongPart(ids, z, MODEL) : null;
    if (s && s.percent > strongHeat(s.id, MODEL).ion_to_percent) {
      if (opts.entropy) throw fail("NOT_AVAILABLE", `${HEAT_ONLY}, and no entropy. ${DILUTE_FIRST}.`);
      return { phase: kind, T, P, composition: z, h_J_mol: strongFlash(ids, names, z, { T, P }, MODEL).H_J_mol, lnFugacity: null, warnings: [HEAT_ONLY] };
    }
    let h = 0, e = null;
    if (kind === "vapour") z.forEach((y, i) => {
      if (!(y > 0)) return;
      if (!volatile[i]) throw fail("BAD_INPUT", `${names[i]} stays in the liquid: it is not in the vapour (mole fraction ${y.toPrecision(3)} given).`);
      h += y * liq.hGas(i, T);
    }); else { e = liq.evaluate(T, z, { slopes: "T" }); h = liq.enthalpy(e); }
    return { phase: kind, T, P, composition: z, h_J_mol: h, ...(kind === "vapour" ? { Z: 1 } : {}), ...(opts.entropy ? { s_J_molK: phaseEntropy(kind, T, P, z, e) } : {}),
      lnFugacity: kind === "vapour" ? z.map(y => Math.log(y * P)) : e.lnp.map(v => v ?? -Infinity), warnings: [] };
  }

  /** The ions, the pH and the activities of a liquid of whole components x at T: for a person who asks. */
  function aqueous(T0, x0) {
    const T = checkTemperature(T0), x = checkComposition(x0, n);
    check(x);
    const s = strongPart(ids, x, MODEL);
    if (s && s.percent > strongHeat(s.id, MODEL).ion_to_percent) throw fail("NOT_AVAILABLE", `${HEAT_ONLY} (${names[s.i]}, ${s.percent.toFixed(1)} % by mass). ${DILUTE_FIRST}.`);
    if (!(x[iw] > 0)) throw fail("BAD_INPUT", "There is no water in this stream, so it has no ions and no pH.");
    liq.reset();
    const l = x.slice(), e = liq.evaluate(T, l), r = e.solution;
    if (!r) return { model: MODEL, T_K: T, pH: null, water_activity: Math.exp(e.lnaw), ionic_strength_mol_kg: 0, species: [], warnings: ["Nothing here gives ions in water."] };
    const { warnings } = check.liquid({ T, P: Infinity, l, e, type: "liquid" }, x), { sys } = e.solver, shown = v => (v < 1e-19 ? 0 : v);
    const own = check.liquid({ T, P: Infinity, l, e, type: "liquid" }, x).aqueous.pH;
    return { model: MODEL, T_K: T, pH: own, pH_convention: own === null ? NO_PH : PH_CONVENTION, ionic_strength_mol_kg: r.ionicStrength, water_activity: Math.exp(e.lnaw),
      components_mol_kg: Object.fromEntries(ids.map((id, i) => [id, l[i] / e.kg]).filter(([id, v]) => id !== "water" && v > 0)),
      species: sys.species.map((id, i) => ({ id, name: speciesRecord(id).name, charge: sys.charge[i], molality: shown(r.molality[i]), activity: shown(Math.exp(r.lnActivity[i])) })),
      // how near each crystal is: 1 is saturated
      saturation: saturation(e, l), ...pairOrigin(sys, r), solids: tools.crystals ? CRYSTALS_LOOKED_FOR : NO_SOLIDS, warnings: warnings.filter(w => !w.startsWith(NO_SOLIDS)) };
  }

  /** The crystals these ions could make, the nearest first: { crystal, name, ratio }, ratio = product of the activities over the solubility constant. */
  function saturation(e, l) {
    if (!tools.crystals) return [];
    const { list, unlisted } = tools.crystals.kit(l), all = [...list, ...unlisted];
    return tools.crystals.saturation(e, all).map((s, i) => ({ crystal: all[i].rec.id, name: all[i].rec.name, ratio: Math.exp(s.value) })).sort((a, b) => b.ratio - a.ratio);
  }

  /** The liquid of a column's stage (src/units/columns/ion-results.js): may the method be used there, what to say, and the crystals it is above saturation for. v null: no vapour. */
  function stageLiquid(T, P, l, v) {
    liq.reset();
    const e = liq.evaluate(T, l), L = l.reduce((a, b) => a + b, 0), kit = tools.crystals?.kit(l), all = kit ? [...kit.list, ...kit.unlisted] : [];
    const { warnings } = check.liquid({ T, P, l, e, v: v ?? [], type: v ? null : "liquid" }, l.map(x => x / L));
    const saturated = all.length ? tools.crystals.saturation(e, all).map((s, i) => ({ crystal: all[i].rec.id, name: all[i].rec.name, ratio: Math.exp(s.value) })).filter(s => s.ratio > 1 + 1e-6) : [];
    return { warnings: warnings.filter(w => !/ would fall out here /.test(w) && !w.startsWith(NO_SOLIDS)), saturated };
  }

  /**
   * Density (kg/m3), viscosity (Pa s) and heat conductivity (W/(m K)) of the liquid x at T: { rho, mu, k, notes }; null without a salt, a strong acid or a base in it, where
   * the units add the pure liquids up as with every other method (always: also then, for the trays of a column whose liquid holds gases that react).
   */
  function solution(T, x, { always = false } = {}) {
    if (dryAlcohol(x) || (!always && !x.some((v, i) => v > 0 && electrolyte[i]))) return null;
    const s = strongPart(ids, x, MODEL);
    if (s) return solutionProperties(saltAlone(s.id, s.percent), T);
    liq.reset();
    return solutionProperties(saltsOf(liq, liq.evaluate(T, x.map(v => Math.max(v, 0))), ud), T);
  }

  // the person's own ion pairs that can take part here
  const ownPairs = (list => { if (!list.length) return []; const has = liq.solverFor(ids.map((_, i) => i).filter(i => i !== iw && roles[i].dissolves)).sys.species;
    return list.filter(p => has.includes(p.pair.cation) && has.includes(p.pair.anion)).map(p => ({ pair: [p.pair.cation, p.pair.anion], what: "ion pair", source: p.source.name })); })((ud?.ionPairs ?? []).filter(p => p.model === MODEL));

  let water = null;
  const refuse = what => () => { throw fail("NOT_AVAILABLE", `${ION_METHOD}: ${what} is not available with salts in water yet. Flashes, bubble and dew points, and the pH and ions of a stream are.`); };
  const info = {
    components: comps.map((c, i) => ({ id: ids[i], name: c.name, formula: c.formula, Tb_K: c.Tb_K })), model: MODEL, method: ION_METHOD, pairs: [], missingPairs: [], estimatedPairs: [],
    vapour: "ideal gas", vapourModel: "ideal", advice: null, userData: [...userDataUsed(ids, ud, []), ...ownPairs],
    electrolytes: { components: ids.filter((_, i) => electrolyte[i]), note: "Whole salts are typed and shown; the ions are found inside the liquid.", sources: cite([...(MODEL === "ENRTL" ? ["akula-2022-enrtl", "hamer-wu-1972", "staples-1981-sulfuric", "ict-1928-vol3"] : ["usgs-phreeqc-pitzer"]), ...ids.flatMap(id => ION_GASES[id]?.source_ids ?? [])]) },
  };
  return {
    ids, names, n, MW, model: MODEL, kind: "ions", stageLiquid, holdsCrystals: !!tools.crystals, ...(solids ? { saltSolids: solids } : {}), vapour: "ideal", electrolyte, nonvolatile: volatile.map(v => !v), userData: ud, info,
    warnings: () => [], extrapolations: () => [], flash, phase, aqueous, solution, strict: strictRanges,
    get water() { return (water ??= reactingWater(liq, ud)); },   // reactions in water with ions (step E7)
    enthalpy: (ph, T, P, z) => phase(ph, T, P, z).h_J_mol, entropy: (ph, T, P, z) => phase(ph, T, P, z, { entropy: true }).s_J_molK,
    bubbleT: point({ given: "P", VF: 0, find: "T" }, vapourOver), bubbleP: point({ given: "T", VF: 0, find: "P" }, vapourOver),
    dewT: point({ given: "P", VF: 1, find: "T" }, r => ({ warnings: r.warnings })), dewP: point({ given: "T", VF: 1, find: "P" }, r => ({ warnings: r.warnings })),
    ...Object.fromEntries([["gammas", "activity coefficients of whole salts"], ["psat", "the vapour pressure of a pure component"], ["equilibrium", "this"], ["boilingPoints", "boiling points of the pure components"], ["isLiquidStable", "a second liquid"],
      ["txy", "the T-x-y diagram"], ["pxy", "the P-x-y diagram"], ["ternaryGrid", "the ternary diagram"], ["residueCurve", "the residue curve"], ["azeotropes", "the search for azeotropes"], ["findAzeotrope", "the search for azeotropes"],
      ["solidSolubility", "solubility (step E7)"], ["solubilityCurve", "solubility (step E7)"], ["liquidusT", "solubility (step E7)"], ["sleDiagram", "solubility (step E7)"]].map(([k, what]) => [k, refuse(what)])),
  };
}
