/**
 * CHEPTA.system(): a thermodynamic system (layer 1, src/thermo/system.js) with the
 * calculation methods of layer 2 attached. Kept in its own file so that both the public
 * entry point (src/index.js) and the workbench view (src/ui/app.js) use the same function.
 */
import { createSystem } from "./thermo/system.js";
import { bubbleT, bubbleP, pureBoilingPoints } from "./equilibrium/bubble.js";
import { dewT, dewP } from "./equilibrium/dew.js";
import { txy, pxy, ternaryGrid } from "./equilibrium/diagrams.js";
import { residueCurve } from "./equilibrium/residue.js";
import { binaryAzeotropes, findAzeotrope } from "./equilibrium/azeotrope.js";
import { isLiquidStable } from "./equilibrium/stability.js";
import { eosMethods } from "./equilibrium/phi-phi.js";
import { flash } from "./equilibrium/flash.js";
import { refuseNotUsableLiquid } from "./thermo/eos/system.js";
import { solidSolubility, solubilityCurve, liquidusT, sleBinary } from "./equilibrium/sle.js";
import { fail } from "./util/errors.js";
import { withInertSolids } from "./equilibrium/inert-solids.js";
import { solidFlash } from "./equilibrium/solid-flash.js";
import { findComponent, componentRecord, isElectrolyte } from "./thermo/components.js";
import { checkUserData } from "./thermo/user-data.js";
import { createIonSystem } from "./equilibrium/ion-system.js";
import { besideSalts } from "./equilibrium/beside-salts.js";

/**
 * Create a system with calculation methods attached.
 *
 * @example
 * const s = CHEPTA.system({ components: ["water", "acetic acid"], model: "NRTL" });
 * s.bubbleT([0.5, 0.5], 101.325)   // { T: 377.2, y: [...], gamma: [...] }
 */
export function system(cfg) {
  const ions = String(cfg?.model ?? "").toUpperCase() === "PITZER";
  // a method for molecules in a flowsheet that has salts elsewhere: built without them (src/equilibrium/beside-salts.js)
  if (!ions && Array.isArray(cfg?.components)) {
    const ud = checkUserData(cfg.userData);
    let ids = null;
    try { ids = cfg.components.map(k => findComponent(k, ud)); } catch { /* createSystem names the problem */ }
    if (ids?.some(isElectrolyte)) {
      if (new Set(ids).size !== ids.length) throw fail("BAD_INPUT", "A component appears twice.");
      const electrolyte = ids.map(isElectrolyte), recs = ids.map(id => componentRecord(id, ud)), molecules = ids.filter((_, i) => !electrolyte[i]);
      if (!molecules.length) throw fail("BAD_INPUT", `${recs.map(r => r.name).join(", ")}: salts alone cannot be calculated; add water and choose the method for salts in water (model "PITZER").`);
      const fluid = system({ ...cfg, components: molecules });
      return besideSalts({ ids, names: recs.map(r => r.name), MW: recs.map(r => r.MW), electrolyte, fluid, info: fluid.info });
    }
  }
  // components that may form a solid in equilibrium in every stream (proposal 0015, section 5;
  // src/equilibrium/solid-flash.js): the system's flash becomes a solid-liquid-vapour flash for them
  if (cfg?.solids != null) {
    const { solids, ...rest } = cfg;
    const list = Array.isArray(solids) ? solids : [solids];
    const sys = system(rest);
    if (!list.length) return sys;
    if (ions) throw fail("NOT_AVAILABLE", "Solids in equilibrium are not calculated with salts in water yet (proposal 0035, step E7). Leave the solids out, or give the unit that makes crystals NRTL as its own property method.");
    if (sys.kind === "eos") throw fail("NOT_AVAILABLE", `A solid in equilibrium needs an activity model for the liquid (its solubility); ${sys.model} is an equation of state.`);
    if (list.length > 1) throw fail("NOT_AVAILABLE", `One component that forms a solid at a time for now (got ${list.join(", ")}).`);
    let id;
    try { id = findComponent(list[0], sys.userData); } catch (e) { throw fail("BAD_INPUT", `solids: ${e.message}`); }
    const i = sys.ids.indexOf(id);
    if (i < 0) throw fail("BAD_INPUT", `solids: ${list[0]} is not a component of this system (${sys.ids.join(", ")}).`);
    if (!sys.solubility?.[i] && !(sys.fusion?.[i]?.Tm_K > 0)) throw fail("MISSING_DATA", `solids: ${sys.names[i]} has no measured solubility curve and no melting data, so its solubility is not known (no open data); add a curve or melting data in My data.`);
    const fluidFlash = sys.flash;
    sys.fluidFlash = fluidFlash;
    sys.flash = solidFlash(sys, i, fluidFlash);
    sys.solids = [id];
    sys.info = { ...sys.info, solids: [sys.names[i]] };
    return sys;
  }
  // inert solids (class "solid", the user's own components for now): the fluid part is a system of its own, and the
  // solids pass through as a phase of their own (src/equilibrium/inert-solids.js)
  if (Array.isArray(cfg?.components) && cfg.components.length) {
    const ud = checkUserData(cfg.userData);
    let recs = null;
    try { recs = cfg.components.map(k => componentRecord(findComponent(k, ud), ud)); } catch { /* createSystem names the problem */ }
    if (recs?.some(r => r.class === "solid")) {
      const ids = cfg.components.map(k => findComponent(k, ud));
      if (new Set(ids).size !== ids.length) throw fail("BAD_INPUT", "A component appears twice.");
      const solid = recs.map(r => r.class === "solid");
      const fluidKeys = ids.filter((_, i) => !solid[i]);
      const fluid = fluidKeys.length ? system({ ...cfg, components: fluidKeys, userData: ud }) : null;
      const base = fluid
        ? { model: fluid.model, vapour: fluid.vapour, kind: fluid.kind, userData: ud, warnings: fluid.warnings, ...(fluid.extrapolations ? { extrapolations: fluid.extrapolations } : {}),
          info: { ...fluid.info, solids: recs.filter(r => r.class === "solid").map(r => r.name) } }
        : { model: cfg.model ?? "NRTL", userData: ud, warnings: () => [], info: { pairs: [], missingPairs: [], solids: recs.map(r => r.name) } };
      return withInertSolids({ ids, names: recs.map(r => r.name), MW: recs.map(r => r.MW), solid,
        cp: recs.map(r => (r.class === "solid" ? r.properties.solidHeatCapacity : null)), fluid, base });
    }
  }
  if (ions) return createIonSystem(cfg);
  const sys = createSystem(cfg);
  sys.flash = (spec, opts) => flash(sys, spec, opts);
  // diagrams work with every model: they use the system's own bubble point (bubble-any.js)
  const diagrams = {
    txy: (P, points) => txy(sys, P, points),
    pxy: (T, points) => pxy(sys, T, points),
    ternaryGrid: (P, n) => ternaryGrid(sys, P, n),
    residueCurve: (x0, P, opts) => residueCurve(sys, x0, P, opts),
    azeotropes: P => binaryAzeotropes(sys, P),
    findAzeotrope: (x0, P) => findAzeotrope(sys, x0, P),
  };
  if (sys.kind === "eos") {
    // model "PR" or "SRK"; solid-liquid equilibrium needs an activity model (or "ideal") for the liquid
    const noSle = () => { throw fail("NOT_AVAILABLE", `Solid solubility uses an activity model for the liquid: use model "NRTL", "UNIQUAC", "WILSON", "MOD-UNIFAC-2" or "ideal", not ${sys.model}.`); };
    // a pair whose k_ij is marked not usable (src/data/kij.json; CO2 + water) is refused wherever a liquid holding it is
    // computed: every bubble and dew point (their liquid, or incipient liquid, holds the feed's components), and a flash
    // whose result has such a liquid; a flash that ends all vapour is not refused
    const plain = eosMethods(sys);
    const guard = (name, label) => (z, given, opts) => { refuseNotUsableLiquid(sys, z, `${sys.model} ${label}`); return plain[name](z, given, opts); };
    const m = Object.assign({}, plain, { bubbleT: guard("bubbleT", "bubble temperature"), bubbleP: guard("bubbleP", "bubble pressure"),
      dewT: guard("dewT", "dew temperature"), dewP: guard("dewP", "dew pressure") });
    sys.flash = (spec, opts) => {
      const r = flash(sys, spec, opts);
      for (const ph of r.phases ?? []) if (ph.type !== "vapour" && ph.fraction > 0) refuseNotUsableLiquid(sys, ph.composition, `${sys.model} flash`);
      return r;
    };
    return Object.assign(sys, m, diagrams, { solidSolubility: noSle, solubilityCurve: noSle, liquidusT: noSle, sleDiagram: noSle });
  }
  return Object.assign(sys, diagrams, {
    bubbleT: (x, P) => bubbleT(sys, x, P),
    bubbleP: (x, T) => bubbleP(sys, x, T),
    dewT: (y, P) => dewT(sys, y, P),
    dewP: (y, T) => dewP(sys, y, T),
    boilingPoints: P => pureBoilingPoints(sys, P),
    // the spinodal test needs no pressure; P is accepted so that every model has one signature
    isLiquidStable: (x, T, P) => isLiquidStable(sys, x, T),
    // solid-liquid equilibrium (proposal 0007, step 4): a pure solid in equilibrium with the liquid
    solidSolubility: (solute, T, opts) => solidSolubility(sys, solute, T, opts),
    solubilityCurve: (solute, opts) => solubilityCurve(sys, solute, opts),
    liquidusT: (solute, x, opts) => liquidusT(sys, solute, x, opts),
    sleDiagram: opts => sleBinary(sys, opts),
  });
}
