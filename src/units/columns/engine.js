/**
 * The column engine (proposal 0015, Part I, section 1, and section 9, contract 3): one engine for every column
 * configuration (distillation, absorber, stripper, extraction). Milestone M2a builds the vapour-liquid cascade with a
 * condenser (total or partial) and a partial reboiler; milestone M2b adds two liquids on the stages (phases "VLL",
 * src/units/columns/two-liquids.js) and a decanter on the condenser; milestone M3 the liquid-liquid cascade of an
 * extraction (phases "LL", src/units/columns/extraction.js, its own equations and solver: no vapour, given stage
 * temperatures); milestone M4 side draws (below) and the design specifications (purity, recovery, a component's flow in
 * a product, a stage temperature: src/units/columns/specifications.js, an outer loop around this solver).
 *
 *   solveCascade({ sys | thermo, stages, feeds, draws: [{ stage, phase: "liquid" | "vapour", rate }], specs,
 *                  ends: { condenser, reflux_liquid, condenser_spec }, phases: "VL" | "VLL", P_kPa, start })
 *   → { stages: [...], converged, residuals: { material, equilibrium, summation, energy, specifications },
 *       tolerances, iterations, warnings, products: { distillate, bottoms, draws }, duties, solver,
 *       specifications?, adjusted? }
 *
 * Units inside the engine: SI (mol/s, K, kPa, J/mol, W).
 *
 * The equations: MESH on equilibrium stages, numbered from the top (1 the condenser, N the partial reboiler, both
 * counted; the conventions of validation/data/columns/README.md), written in the variables of Naphtali and Sandholm:
 * per stage j the component flows of the liquid l_ij and of the vapour v_ij leaving it, and its temperature T_j
 * (L_j = sum_i l_ij, V_j = sum_i v_ij, x = l / L, y = v / V), as the open source code of DWSIM documents them
 * (DWSIM, GPL-3.0, DWSIM.UnitOperations/UnitOperations/RigorousColumnSolvers/NewtonRaphson.vb, class
 * NaphtaliSandholmMethod, branch "windows", https://github.com/DanWBR/dwsim, read 2026-10-29):
 *
 *   M_ij = l_ij + v_ij - l_i,j-1 - v_i,j+1 - f_ij = 0                       (material, one per component)
 *   E_ij = K_ij l_ij V_j / L_j - v_ij = 0                                   (equilibrium, K_ij = K_i(x_j, y_j, T_j, P))
 *   H_j  = L_j-1 h_L,j-1 + V_j+1 h_V,j+1 + H_F,j - L_j h_L,j - V_j h_V,j = 0   (energy; Q_j = 0 inside the column)
 *
 * Side draws (milestone M4): a liquid draw U_j or a vapour draw W_j of a given rate (mol/s) leaves an equilibrium stage
 * between the condenser and the reboiler with the composition and the enthalpy of that stage's liquid or vapour; l_ij
 * and v_ij stay the flows that go on to the next stage, so that the balances read, with r_L = U_j / L_j and
 * r_V = W_j / V_j (the ratios of side stream to interstage flow of The ChemSep Book, H. A. Kooijman and R. Taylor, 2nd
 * edition, 2006, public domain, http://www.chemsep.org/downloads/docs/book2.pdf, section 13.2.1, eqs. 13.1 to 13.3,
 * p. 192, read 2026-11-11):
 *
 *   M_ij = (1 + r_L) l_ij + (1 + r_V) v_ij - l_i,j-1 - v_i,j+1 - f_ij = 0
 *   H_j  = L_j-1 h_L,j-1 + V_j+1 h_V,j+1 + H_F,j - (L_j + U_j) h_L,j - (V_j + W_j) h_V,j = 0
 *
 * A draw involves its own stage's variables only, so the Jacobian stays block-tridiagonal. With two liquids on the
 * stage a liquid draw takes both in their proportion. The bottoms are then B = F - D - sum(U + W).
 *
 * The summations are met by the definitions of x and y. A total condenser (stage 1) is not an equilibrium stage: its
 * "vapour" variables hold the liquid distillate d_i, and its E equations say that the reflux and the distillate have one
 * composition, l_i D - d_i L = 0 for all components but the last, and that the liquid is at its bubble point,
 * sum_i K_i x_i - 1 = 0 (DWSIM writes the same two conditions for its total condenser). The energy balances of the
 * condenser and of the reboiler are replaced by the two specifications; their duties follow from those balances. A
 * specification of a duty keeps that balance, with the duty given.
 * A vapour + liquid condenser (condenser "vapour_liquid"; proposal 0026) is an equilibrium stage as the partial one,
 * whose liquid is split, with one composition, into the reflux l_i1 and the liquid distillate r l_i1 (r = U1 / L1, the
 * side-stream ratio of The ChemSep Book, section 13.2.1); r is one more unknown and the condenser's own specification
 * (ends.condenser_spec: its temperature T_K, the vapour distillate's flow vapour_rate, or the vapour's share
 * vapour_share) one more row; the reflux ratio is L1 / U1 and the distillate flow U1 + V1 (the maintainer, 2026-11-18).
 * A decanter (condenser "decanter", phases "VLL"; milestone M2b) is a total condenser whose liquid splits into two: its
 * "liquid" variables hold the reflux (one of the two liquids, returned entirely) and its "vapour" variables the other
 * liquid, the distillate. Its E equations say that both liquids are in equilibrium with one vapour,
 * K_i(x_reflux) x_reflux,i - K_i(x_distillate) x_distillate,i = 0 (equal activities), and its energy row that the reflux
 * is at its bubble point, sum_i K_i x_i - 1 = 0; the condenser's energy balance gives its duty, and the column takes one
 * specification, on the bottom, a product flow, or the bottoms' purity among the MESH equations (MESH_SPECS: its row
 * ln(x_i / value) = 0 on the reboiler's row, as DWSIM writes a component fraction; proposal 0025, step 2, set by
 * specifications.js). With two liquids on the stages, each stage's whole liquid takes the
 * place of the one liquid, its K-values and enthalpy from the stage's liquid-liquid split (two-liquids.js). Each
 * specification is written on the stage whose
 * variables it holds, so that the Jacobian stays block-tridiagonal; a product flow is written on the other end where
 * needed, as B = F - D (true at every solution, since the material balances then close).
 *
 * The solver, as NeqSim's column documentation describes its Naphtali-Sandholm solver ("a finite-difference
 * block-tridiagonal Jacobian from neighboring tray couplings", "a guarded Newton line search with flow and temperature
 * trust limits", started from a robust first solution; https://equinor.github.io/neqsim/wiki/distillation_column, read
 * 2026-10-29), written anew here, not translated:
 *  1. the start: constant molar overflow from the specifications and the feeds' liquid fractions, then the bubble-point
 *     method of Wang and Henke as DWSIM's BubblePoint.vb documents it (same repository and date): the component
 *     balances as one tridiagonal system per component at fixed K, each stage's temperature at its bubble point, and
 *     the vapour flows from the energy balances, alpha_j V_j + beta_j V_j+1 = gamma_j, repeated a few times. Only a
 *     first guess: a previous solution of the same column (`start`) replaces it when given. With a decanter whose
 *     bubble-point starts all hold one liquid in the condensate (a feed with a little entrainer), the entrainer start
 *     (proposal 0025, step 1; entrainerStart): the top vapour at the heterogeneous azeotrope, the decanter on its tie
 *     line, the stages between interpolated, as the open sources build the initial profile of such a column; it is
 *     also the very last attempt of any column with a decanter where everything else failed (the maintainer,
 *     2026-11-18; docs/decisions/2026-11-18-04-entrainer-start-last.md);
 *  2. Newton's method on all N (2C + 1) equations together: the Jacobian by central differences, stage by stage (a
 *     stage's K-values and enthalpies depend on its own variables only), solved by Gaussian elimination with partial
 *     pivoting inside the band; the step taken in the logarithms of the component flows (a trace flow can fall by
 *     orders of magnitude without turning negative; at most a factor e^5 per step), limited to 20 K on any stage, and
 *     halved until the scaled residual falls;
 *     Newton gives up when its residual has not fallen a thousandfold in PATIENCE iterations (unless maxIterations is
 *     given: each attempt then runs to it); for the start only, a stage's bubble point that does not exist because of
 *     traces is taken without them (startBubbleT);
 *  3. if Newton fails from the start, by continuation: the column is solved
 *     with every component's ln K replaced by their mean (no separation, an easy column), and the differences are
 *     brought back in steps, each solve started from the previous one (this project's choice of a continuation method;
 *     NeqSim reaches its product specifications in steps too). Before it, where non-condensable gases in the feed kept the
 *     start far too cold, the start for them (nonCondensable; docs/decisions/2026-12-22-03-rigorous-column-more-gas.md): the bubble-point
 *     start from the bubble point of the feed without its gases. Long columns with very pure products need it: their
 *     equations are nearly singular, and a small residual can hide a large distance from the solution. The mean is the
 *     plain mean over the components; after every other attempt (step 4), the mean weighted by the stage's liquid
 *     (CONTINUATION_MEANS; 2026-11-17: a trace component weighs as much as the main ones in the plain mean);
 *  4. if all of that fails (and no maxIterations is given), Newton resumed from where each cold start stopped, to
 *     LONG_NEWTON iterations in all, without the early stop.
 *     A solver that does not converge says so
 *     (NO_CONVERGENCE) with what it tried and its residuals by group: it is not a statement that the column has no
 *     solution.
 * The column counts as solved only when every group of residuals meets its tolerance (TOLERANCES, stated in the
 * result): proposal 0015's "every stage's balances closed".
 *
 * After it converges:
 *  - the phase-stability check: with phases "VL" the liquid of every stage is tested for a split into two liquids
 *    (Michelsen's tangent-plane test of src/equilibrium/stability.js for activity models, src/equilibrium/eos-stability.js
 *    for an equation of state). A stage where a second liquid would form is refused (PHASE_SPLIT), never returned as a
 *    metastable one-liquid answer (contract 3). With phases "VLL" each of a stage's two liquids is tested for a third,
 *    which is refused (as by the flash); a decanter whose two liquids came out the same is refused;
 *  - the dry-stage warning (DRY_STAGE): a stage between the condenser and the reboiler whose liquid falls below
 *    DRY_FRACTION (1 %) of the column's largest vapour flow (this project's choice, no open source found; W7's case D1
 *    holds for any threshold between 0.001 and 2/3), or a stage below the condenser whose vapour falls below 1/TURNDOWN
 *    of the column's largest vapour flow (the bubble-cap turndown of 5 in the open source cited at TURNDOWN). The
 *    hydraulic checks with the trays' geometry (flooding, weeping) are the Column block's sizing option
 *    (./hydraulics.js, milestone M2b).
 *
 * The thermodynamics reach the engine as an adapter (`thermo`), built from the flowsheet's system by cascadeThermo(sys)
 * or written directly for a model system (test/columns-rigorous.test.js): { n, names, lnK(x, y, T, j?), hL(x, T, j?),
 * hV(y, T), bubbleT(x), stable?(x, T), warnings?(T) }, at the column's pressure (j, the stage, is only a hint for the
 * two-liquid adapter's starts). The column's own property method (milestone M2b) is the block's: it passes that
 * method's system, and the P-H boundary at its streams (src/units/columns/column.js). *
 * Two liquids on the stages (phases "VLL") have two formulations (two_liquid_stage; proposal 0024, part (c)): "split",
 * the default, the stage's tangent-plane test and liquid-liquid split (two-liquids.js); "smooth", a smoothed
 * complementarity between the second liquid's fraction and the tangent-plane distance, solved with its smoothing
 * parameter lowered in steps (SMOOTH_EPS, each step started from the last solution), the result's solver record
 * holding the steps and the check of every stage's phases. A decanter's reflux keeps its one-liquid K-values.
 * A second liquid of a feed that bypassed the stages into the decanter (proposal 0024, part (b)) enters as
 * opts.condenserFeed: a feed of stage 1, split there with the condensate.
 *
 * A dimerizing acid in the vapour (acetic acid; the chemical theory of src/thermo/vapour.js; decision 2026-11-11-08):
 * the stage's x, y and flows are apparent (a dimer counts as two molecules), and its K-values are sys.lnKAssociation,
 * ln K_i = ln(gamma_i f_i^0 / (phi_i P)) with the fugacity of each component the partial pressure of its monomer at the
 * stage's y, T and P; the vapour's enthalpy (sys.enthalpy) holds the dimers' enthalpy of dimerization. The same
 * fugacities as the bubble point and the flash. Two liquids on the stages with it are refused (two-liquids.js).
 */
import { fail } from "../../util/errors.js";
import { checkTime } from "../../util/progress.js";
import { strictRanges } from "../../util/ranges.js";
import { anyBubbleT } from "../../equilibrium/bubble-any.js";
import { sleRhs } from "../../equilibrium/sle.js";
import { pure } from "../../thermo/pure.js";
import { liquidTangentPlane } from "../../equilibrium/stability.js";
import { tpdStability } from "../../equilibrium/eos-stability.js";
import { twoLiquidThermo, SMOOTH_EPS, TWO_LIQUID_STAGES } from "./two-liquids.js";
import { solveLiquidCascade } from "./extraction.js";
import { GAS_K } from "./shortcut.js";
import { DESIGN_SPECS, hasDesign, solveSpecified } from "./specifications.js";
import { solveIonStages, workingComponents } from "./ion-stages.js";
import { ionLiquid } from "../../thermo/electrolyte/liquid.js";

export const CASCADE_PHASES = Object.freeze(["VL", "LL", "VLL"]);
/** The column's top: a total or partial condenser, a decanter, a condenser with a vapour and a liquid distillate
 *  (proposal 0026), or none (absorber, stripper). */
export const CONDENSERS = Object.freeze(["total", "partial", "decanter", "vapour_liquid", "none"]);
/** The vapour + liquid condenser's own specification (proposal 0026; exactly one): its temperature (IDAES's partial
 *  condenser), the vapour distillate's flow (DWSIM's Partial_Condenser) or the vapour's share of the distillate. */
export const CONDENSER_SPECS = Object.freeze(["T_K", "vapour_rate", "vapour_share"]);
/** The specifications of milestone M2a, and those that come later (M4). */
export const CASCADE_SPECS = Object.freeze(["reflux_ratio", "boilup_ratio", "distillate_rate", "bottoms_rate", "condenser_duty", "reboiler_duty", "reflux_rate", "distillate_to_feed"]);
/** The bottoms' fraction of a component written among the MESH equations (proposal 0025, step 2; docs/decisions/
 *  2026-11-18-07-purity-in-mesh.md), set by specifications.js for a column with a decanter: { kind: "bottoms_fraction",
 *  i, value, basis: "mole" | "mass", MW?, startD }. Its row is ln(x_i / value) = 0 (mass basis: the mass fraction), the
 *  form of DWSIM's Naphtali-Sandholm solver, in place of the reboiler's energy balance (specFraction below). */
export const MESH_SPECS = Object.freeze(["bottoms_fraction", "product_spec"]);
/**
 * The product specifications among the MESH equations (proposal 0028, item 1; docs/decisions/2026-11-26-01-column-specs-
 * in-mesh.md), set by specifications.js when the column has a restart profile: { kind: "product_spec", target:
 * "fraction" | "recovery" | "component_flow", product: "distillate" | "vapour_distillate" | "bottoms" | "side_draw",
 * draw?: index of a side draw of given rate, i, value, basis: "mole" | "mass", MW? }. Each takes the place of the energy
 * balance of an end whose own specification is free (the condenser for a distillate specification, the reboiler for a
 * bottoms one where free, else the other free end), as The ChemSep Book (2nd ed., section 13.2.4) and DWSIM's
 * NewtonRaphson.vb write them:
 *
 *   fraction        ln(x_P,i / value) = 0       (mass basis: the mass fraction)
 *   recovery        ln(p_i / (value f_i)) = 0   (f_i the component's total feed)
 *   component_flow  ln(p_i / value) = 0         (mol/s; mass basis: kg/s)
 *
 * p the product's component flows: the condenser's distillate (its "vapour" variables: total, partial, decanter), the
 * vapour + liquid condenser's liquid distillate r l_1 or its vapour v_1, the reboiler's liquid, a side draw's liquid or
 * vapour at its rate. A row that reads another stage than its own end widens the band of the Newton matrix to that
 * stage. Solved only from a given start (startOnly): where Newton from it fails, the column is not converged, and
 * specifications.js runs its outer loop.
 */
export const PRODUCT_TARGETS = Object.freeze(["fraction", "recovery", "component_flow", "component_ratio"]);
/** The flows a ratio of two flows may name (proposal 0029, step 5): flow_ratio { numerator: { flow, draw? }, denominator }. */
export const FLOW_TERMS = Object.freeze(["reflux", "distillate", "vapour_distillate", "bottoms", "boilup", "feed", "side_draw"]);
/** The dry-stage threshold of the liquid: below this fraction of the column's largest vapour flow (this project's
 *  choice: no open source gives one for equilibrium stages without the trays' geometry). */
export const DRY_FRACTION = 0.01;
/** The vapour's: the largest turndown ratio of the open source, 5 for bubble-cap trays (sieve 2, valve 4; M. Fermeglia,
 *  "Staged column design", Separation Processes, University of Trieste, 2021, slide 54, free to read: the ratio of the
 *  largest vapour flow, at flooding, to the smallest, at excessive weeping). A stage below 1/5 of the column's largest
 *  vapour flow is outside even that range if the column has one diameter. */
export const TURNDOWN = 5;
/** The start reflux ratios a column with a decanter tries in turn (this project's choice; the decanter's reflux is not a
 *  specification, only the start needs a value). */
const DECANTER_START_REFLUX = [1, 3, 0.5, 2, 5];
/** J/mol: the energy residuals are divided by F times this, as W7's reference does. */
export const H_SCALE = 1e4;
/** The largest change of the logarithm of a component flow in one Newton step (a factor of e^5, about 150). */
const LN_STEP = 5;
/** Newton gives up when its scaled residual has not fallen a thousandfold in this many iterations. */
const PATIENCE = 12;
/**
 * The iterations of the last attempt, when every other has failed and no maxIterations is given: Newton resumed from
 * the cold start that came nearest, without the early stop. On two-liquid columns Newton can sit on a plateau of the
 * residual for 30 to 40 iterations and then converge quadratically (CHEPTA-Lab's column 5 of the ethyl acetate plant,
 * 46 to 53 iterations; 2026-11-14, EA-12), which PATIENCE cuts off. This project's choice of the number.
 */
const LONG_NEWTON = 100;
/**
 * The vapour + liquid condenser given by its temperature, reached from a column at a vapour share (proposal 0029,
 * step 1; CHEPTA-Lab M6, 2026-11-26): at most this many solves in the condenser's temperature, a step halved down to
 * this fraction of the way (this project's choice).
 */
const VIA_SHARE = Object.freeze({ maxSteps: 24, minStep: 1 / 64 });
/** The bounds of the vapour share that starts that path (this project's choice: a share of 0.1 % to 99.9 %). */
/** The vapour share above which a failed column's message says that a small liquid distillate means a small reflux. */
const LARGE_SHARE = 0.5;
const VIA_SHARE_BOUNDS = Object.freeze([1e-3, 0.999]);
/**
 * The means of the continuation in the relative volatilities: "plain", the mean of ln K_i over the components (as
 * before 2026-11-17), then, as the very last attempt, "liquid", the mean weighted by the stage's liquid. This project's
 * choice (proposal 0024's work on CHEPTA-Lab's column 11; docs/decisions/2026-11-17-01-two-liquid-columns.md).
 */
const CONTINUATION_MEANS = Object.freeze(["plain", "liquid"]);
/**
 * The tolerances a solution must meet, by group: material in mol/s relative to the total feed, energy in W relative to
 * the total feed times H_SCALE, equilibrium and summation in mole fraction, specifications relative to their value
 * (W7's cases: "every stage's balances closed to 1e-8"; these are tighter).
 */
export const TOLERANCES = Object.freeze({ material: 1e-10, energy: 1e-10, equilibrium: 1e-10, summation: 1e-10, specifications: 1e-10 });

const sum = v => v.reduce((a, b) => a + b, 0);
const fmt = v => +Number(v).toPrecision(4);

/**
 * The thermodynamic adapter of a flowsheet's system at pressure P (kPa): K-values from sys.lnKValues (activity models,
 * with their vapour model), from sys.lnKAssociation (an activity model with the chemical theory of a dimerizing acid)
 * or from the fugacity coefficients of an equation of state; enthalpies from sys.enthalpy;
 * bubble temperatures from the bubble-point solvers; the liquid's stability against a second liquid.
 */
export function cascadeThermo(sys, P) {
  if (Array.isArray(sys.solid) && sys.solid.some(Boolean)) throw fail("NOT_AVAILABLE", "Column: a flowsheet with inert solids cannot be distilled by the rigorous column yet.");
  if (sys.kind === "ions") return ionThermo(sys, P);
  const eos = sys.kind === "eos";
  // a dimerizing acid (the chemical theory, src/thermo/vapour.js): the K-values with the vapour's true species
  // (sys.lnKAssociation), which depend on the vapour's apparent composition as an equation of state's do
  const kOf = sys.lnKValues ?? sys.lnKAssociation;
  if (!eos && !kOf) throw fail("NOT_AVAILABLE", "Column: this system gives no K-values for the rigorous column.");
  const lnK = eos
    ? (x, y, T) => { const a = sys.lnPhi(T, P, x, "liquid"), b = sys.lnPhi(T, P, y, "vapour"); return a.map((v, i) => v - b[i]); }
    : (x, y, T) => kOf(x, y, T, P);
  return {
    n: sys.n, names: sys.names, P_kPa: P, lnK, ...(sys.nonvolatile?.some(Boolean) ? { nonvolatile: sys.nonvolatile.slice() } : {}),
    // the critical temperatures, for a column's start only (startBubbleT: a stage liquid holding non-condensable gases)
    Tc: Array.from({ length: sys.n }, (_, i) => sys.info?.components?.[i]?.Tc_K ?? sys.eos?.comps?.[i]?.Tc_K ?? null),
    // the melting temperatures and enthalpies of fusion, for a column's start only (belowFreezing; decision
    // 2026-12-11-02)
    get fusion() { return fusionOf(sys); },
    hL: (x, T) => sys.enthalpy("liquid", T, P, x),
    hV: (y, T) => sys.enthalpy("vapour", T, P, y),
    bubbleT: x => anyBubbleT(sys, x, P).T,
    // for a column's start only (startBubbleT): an equation of state's bubble point without its liquid-stability test
    ...(eos ? { bubbleTUnchecked: x => anyBubbleT(sys, x, P, { stability: false }).T } : {}),
    stable(x, T) {
      if (sys.n < 2) return { stable: true };
      if (eos) { const s = tpdStability(sys.eos, T, P, x, "liquid"); return { stable: s.stable || s.trialRoot === "vapour", trial: s.trial }; }
      const s = liquidTangentPlane(sys, x, T);
      return { stable: s.stable, trial: s.trial };
    },
    warnings: T => (sys.warnings ? sys.warnings(T, P) : []),
  };
}

/**
 * The adapter of a system with ions (methods "PITZER" and "ENRTL"; proposal 0035, step E9). The stages are solved by ./ion-stages.js with the liquid of
 * `ions`; the functions here serve the specifications' first guesses and the checks after the solve.
 */
const ION_KIT = new WeakMap();
export function ionKit(sys) {
  let ions = ION_KIT.get(sys);
  if (!ions) {
    const liquid = ionLiquid(sys.ids, sys.userData, sys.model), work = workingComponents(liquid, sys.userData);
    work.liquid = work.same ? ionLiquid(sys.ids, sys.userData, sys.model) : ionLiquid(work.ids, sys.userData, sys.model);
    ION_KIT.set(sys, (ions = { liquid, work, userData: sys.userData, model: sys.model }));
  }
  return ions;
}
function ionThermo(sys, P) {
  const ions = ionKit(sys), { liquid } = ions;
  return {
    n: sys.n, names: sys.names, P_kPa: P, ions, nonvolatile: sys.nonvolatile.slice(),
    lnK: (x, y, T) => { liquid.reset(); return liquid.evaluate(T, x).lnp.map((v, i) => (v === null || !(x[i] > 0) ? -700 : v - Math.log(x[i] * P))); },
    hL: (x, T) => sys.enthalpy("liquid", T, P, x), hV: (y, T) => sys.enthalpy("vapour", T, P, y), bubbleT: x => sys.bubbleT(x, P).T, warnings: () => [],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Linear algebra: Gaussian elimination with partial pivoting inside a band (kl below, ku above the diagonal; the
// pivoting widens the upper band to kl + ku). Storage: row r holds columns r - kl .. r + kl + ku.

function bandMatrix(n, kl, ku) {
  const w = 2 * kl + ku + 1;
  return { n, kl, ku, w, a: new Float64Array(n * w) };
}
const bandAt = (B, r, c) => r * B.w + (c - r + B.kl);

function bandSolve(B, b) {
  const { n, kl, ku, a } = B, x = Float64Array.from(b);
  const span = kl + ku;
  for (let k = 0; k < n; k++) {
    const rmax = Math.min(n - 1, k + kl);
    let p = k, best = Math.abs(a[bandAt(B, k, k)]);
    for (let r = k + 1; r <= rmax; r++) { const v = Math.abs(a[bandAt(B, r, k)]); if (v > best) { best = v; p = r; } }
    if (!(best > 0)) return null;
    const cmax = Math.min(n - 1, k + span);
    if (p !== k) {
      for (let c = k; c <= cmax; c++) { const i = bandAt(B, k, c), j = bandAt(B, p, c); const t = a[i]; a[i] = a[j]; a[j] = t; }
      const t = x[k]; x[k] = x[p]; x[p] = t;
    }
    const piv = a[bandAt(B, k, k)];
    for (let r = k + 1; r <= rmax; r++) {
      const ir = bandAt(B, r, k), f = a[ir] / piv;
      if (f === 0) continue;
      a[ir] = 0;
      for (let c = k + 1; c <= cmax; c++) a[bandAt(B, r, c)] -= f * a[bandAt(B, k, c)];
      x[r] -= f * x[k];
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    let s = x[k];
    const cmax = Math.min(n - 1, k + kl + ku);
    for (let c = k + 1; c <= cmax; c++) s -= a[bandAt(B, k, c)] * x[c];
    x[k] = s / a[bandAt(B, k, k)];
  }
  return x.every(Number.isFinite) ? x : null;
}

/** A tridiagonal system: sub a, diagonal b, super c, right-hand side d; with partial pivoting (Thomas' algorithm
 *  without pivoting loses the trace components of a long column, whose matrix is not diagonally dominant). */
function tridiagonal(a, b, c, d) {
  const n = b.length, B = bandMatrix(n, 1, 1);
  for (let j = 0; j < n; j++) {
    B.a[bandAt(B, j, j)] = b[j];
    if (j > 0) B.a[bandAt(B, j, j - 1)] = a[j];
    if (j < n - 1) B.a[bandAt(B, j, j + 1)] = c[j];
  }
  return bandSolve(B, d) ?? d.map(() => NaN);
}

// ---------------------------------------------------------------------------------------------------------------
// The input

function checkInput({ stages, feeds, draws, specs, ends, phases, duties, pumparounds }, n) {
  if (phases !== "VL" && phases !== "VLL") {
    throw fail("BAD_INPUT", `Column: phases must be one of ${CASCADE_PHASES.join(", ")} (got ${JSON.stringify(phases)}).`);
  }
  const N = Number(stages);
  if (!(Number.isInteger(N) && N >= 3)) throw fail("BAD_INPUT", `Column: the number of stages must be a whole number of 3 or more, the condenser and the reboiler included (got ${JSON.stringify(stages)}).`);
  const condenser = ends?.condenser ?? "total";
  if (!CONDENSERS.includes(condenser)) throw fail("BAD_INPUT", `Column: condenser must be ${CONDENSERS.map(c => `"${c}"`).join(", ")} (got ${JSON.stringify(condenser)}).`);
  const reboiler = ends?.reboiler ?? "partial";
  if (!["partial", "none"].includes(reboiler)) throw fail("BAD_INPUT", `Column: reboiler must be "partial" or "none" (got ${JSON.stringify(reboiler)}).`);
  const hasCondenser = condenser !== "none", hasReboiler = reboiler !== "none";
  if (hasCondenser && !hasReboiler) throw fail("NOT_AVAILABLE", "Column: a condenser without a reboiler (a refluxed absorber) is not built; the column has a condenser with a partial reboiler (distillation), neither (absorber, stripper), or a partial reboiler alone (reboiled stripper).");
  const decanter = condenser === "decanter";
  if (decanter && phases !== "VLL") throw fail("BAD_INPUT", "Column: a decanter on the condenser separates two liquids; turn on \"look for two liquids on the stages\" (phases \"VLL\", activity models).");
  // the vapour + liquid condenser (proposal 0026): one specification of its own, besides the column's two
  const vl = condenser === "vapour_liquid";
  const cs = ends?.condenser_spec ?? null;
  if (cs != null && !vl) throw fail("BAD_INPUT", `Column: a condenser specification (${JSON.stringify(cs?.kind)}) is the vapour + liquid condenser's: give it with condenser "vapour_liquid".`);
  let cspec = null;
  if (vl) {
    if (!cs || !CONDENSER_SPECS.includes(cs.kind)) throw fail("BAD_INPUT", `Column: the vapour + liquid condenser takes one specification of its own, besides the column's two: its temperature (T_K), the vapour distillate's flow (vapour_rate, mol/s) or the vapour's share of the distillate (vapour_share); got ${JSON.stringify(cs)}.`);
    const v = Number(cs.value);
    if (cs.kind === "T_K" && !(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: the condenser's temperature must be above 0 K (got ${JSON.stringify(cs.value)}).`);
    if (cs.kind === "vapour_share" && !(v > 0 && v < 1)) throw fail("BAD_INPUT", `Column: the vapour's share of the distillate must be between 0 and 1, both excluded (got ${JSON.stringify(cs.value)}); for no vapour use a total condenser, for no liquid distillate a partial one.`);
    if (cs.kind === "vapour_rate" && !(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: the vapour distillate's flow must be above zero (got ${JSON.stringify(cs.value)}); for no vapour use a total condenser.`);
    cspec = { kind: cs.kind, value: v };
  }
  const refluxLiquid = ends?.reflux_liquid ?? "light";
  if (decanter && !["light", "heavy"].includes(refluxLiquid)) throw fail("BAD_INPUT", `Column: reflux_liquid must be "light" or "heavy", the liquid of the decanter that returns to the column (got ${JSON.stringify(refluxLiquid)}).`);
  if (!Array.isArray(feeds) || !feeds.length) throw fail("BAD_INPUT", "Column: give at least one feed.");
  // a feed enters an equilibrium stage: not the condenser, and not the reboiler (as in the M2a cases; a feed meant for
  // the reboiler enters the stage above it)
  const first = hasCondenser ? 2 : 1, last = hasReboiler ? N - 1 : N;
  const fs = feeds.map((f, k) => {
    const s = Number(f.stage);
    if (!(Number.isInteger(s) && s >= first && s <= last)) throw fail("BAD_INPUT", `Column: feed ${k + 1} enters stage ${JSON.stringify(f.stage)}; a feed enters a stage ${hasCondenser || hasReboiler ? `between ${hasCondenser ? "the condenser (1)" : "the top (1)"} and ${hasReboiler ? `the reboiler (${N})` : `the bottom (${N})`}, so ${first} to ${last}` : `from 1 (the top) to ${N} (the bottom)`}.`);
    if (!Array.isArray(f.flows) || f.flows.length !== n || f.flows.some(v => !(v >= 0))) throw fail("BAD_INPUT", `Column: feed ${k + 1} needs ${n} component flows, none negative.`);
    if (!Number.isFinite(f.H_W)) throw fail("BAD_INPUT", `Column: feed ${k + 1} needs its enthalpy flow H_W.`);
    return { stage: s - 1, flows: f.flows.map(Number), H_W: f.H_W, q: f.q, T_K: f.T_K };
  });
  const F = sum(fs.map(f => sum(f.flows)));
  if (!(F > 0)) throw fail("BAD_INPUT", "Column: the feeds have no flow.");
  // side draws: a liquid or a vapour of a given rate from an equilibrium stage between the condenser and the reboiler
  if (draws != null && !Array.isArray(draws)) throw fail("BAD_INPUT", `Column: draws must be a list such as [{ stage: 8, phase: "liquid", rate: 5 }] (got ${JSON.stringify(draws)}).`);
  if (draws?.length && !(hasCondenser && hasReboiler)) throw fail("NOT_AVAILABLE", "Column: side draws are built for a column with a condenser and a reboiler (distillation); an absorber or a stripper with a side draw is not built.");
  // (proposal 0029, step 4: a draw given as a share of the stage's liquid or vapour, U = s (L + U), or, from
  // specifications.js only, a draw whose rate is one more variable of its stage, found for a specification: free)
  const ds = (draws ?? []).map((d, k) => {
    const s = Number(d?.stage), phase = d?.phase ?? "liquid", rate = Number(d?.rate);
    if (!(Number.isInteger(s) && s >= 2 && s <= N - 1)) throw fail("BAD_INPUT", `Column: side draw ${k + 1} leaves stage ${JSON.stringify(d?.stage)}; a side draw leaves a stage between the condenser (1) and the reboiler (${N}), so 2 to ${N - 1} (the condenser's and the reboiler's liquids are the distillate and the bottoms).`);
    if (!["liquid", "vapour"].includes(phase)) throw fail("BAD_INPUT", `Column: side draw ${k + 1}: phase must be "liquid" or "vapour" (got ${JSON.stringify(d?.phase)}).`);
    if (d?.share != null) {
      const sh = Number(d.share);
      if (d.rate != null) throw fail("BAD_INPUT", `Column: side draw ${k + 1}: give its rate or its share of the stage's ${phase}, not both.`);
      if (!(sh > 0 && sh < 1)) throw fail("BAD_INPUT", `Column: side draw ${k + 1}: its share is the part of the ${phase} leaving stage ${s} that is drawn, between 0 and 1, both excluded (got ${JSON.stringify(d.share)}).`);
      return { stage: s - 1, phase, rate: null, share: sh, free: false };
    }
    if (!(Number.isFinite(rate) && rate > 0)) throw fail("BAD_INPUT", `Column: side draw ${k + 1} needs a rate above zero, in mol/s (got ${JSON.stringify(d?.rate)}).`);
    return { stage: s - 1, phase, rate, share: null, free: !!d.free };
  });
  if (ds.filter(d => d.free).some((d, k, a) => a.findIndex(q => q.stage === d.stage) !== k)) throw fail("NOT_AVAILABLE", "Column: two side draws whose rates are found leave one stage; give one of them its rate.");
  const drawn = sum(ds.filter(d => !d.free && d.share == null).map(d => d.rate));
  if (!(drawn < F)) throw fail("BAD_INPUT", `Column: the side draws take ${fmt(drawn)} mol/s, as much as the feeds or more (${fmt(F)} mol/s): nothing is left for the distillate and the bottoms. Take smaller side draws.`);
  const Fnet = F - drawn;
  // pumparounds (proposal 0029, step 6): a liquid drawn from stage `from` at a given rate, cooled by a duty or to a
  // temperature, and returned to stage `to` above it; both between the condenser and the reboiler
  const pas = (Array.isArray(pumparounds) ? pumparounds : pumparounds == null ? [] : [null]).map((q, k) => {
    const from = Number(q?.from), to = Number(q?.to), rate = Number(q?.rate);
    if (!(hasCondenser && hasReboiler)) throw fail("NOT_AVAILABLE", "Column: pumparounds are built for a column with a condenser and a reboiler (distillation).");
    if (!(Number.isInteger(from) && Number.isInteger(to) && to >= 2 && from <= N - 1 && to < from)) throw fail("BAD_INPUT", `Column: pumparound ${k + 1} draws its liquid from a stage and returns it to a stage above it, both between the condenser (1) and the reboiler (${N}): 2 <= to < from <= ${N - 1} (got from ${JSON.stringify(q?.from)}, to ${JSON.stringify(q?.to)}).`);
    if (!(Number.isFinite(rate) && rate > 0)) throw fail("BAD_INPUT", `Column: pumparound ${k + 1} needs a rate above zero, in mol/s (got ${JSON.stringify(q?.rate)}).`);
    const hasQ = q.Q_W != null, hasT = q.return_T_K != null;
    if (hasQ === hasT) throw fail("BAD_INPUT", `Column: pumparound ${k + 1}: give its duty (Q_W, negative: heat removed) or its return temperature (return_T_K), one of them.`);
    const v = Number(hasQ ? q.Q_W : q.return_T_K);
    if (!Number.isFinite(v) || (hasT && !(v > 0))) throw fail("BAD_INPUT", `Column: pumparound ${k + 1}: ${hasQ ? "Q_W must be a number" : "return_T_K must be above 0 K"} (got ${JSON.stringify(hasQ ? q.Q_W : q.return_T_K)}).`);
    return { from: from - 1, to: to - 1, rate, ...(hasQ ? { Q_W: v } : { return_T_K: v }) };
  });
  // subcooling of a total condenser (proposal 0029, step 2): its reflux and distillate leave dT below their bubble point
  const subcool = ends?.subcooling_K == null ? 0 : Number(ends.subcooling_K);
  if (!(subcool >= 0 && Number.isFinite(subcool))) throw fail("BAD_INPUT", `Column: subcooling_K must be 0 or more (got ${JSON.stringify(ends.subcooling_K)}).`);
  if (subcool > 0 && condenser !== "total") throw fail("NOT_AVAILABLE", `Column: subcooling is built for a total condenser (its reflux and distillate leave below their bubble point); the ${condenser === "decanter" ? "decanter" : condenser === "vapour_liquid" ? "vapour + liquid condenser" : condenser === "partial" ? "partial condenser" : "column without a condenser"} has none.`);
  if (cspec?.kind === "vapour_rate" && !(cspec.value < Fnet)) throw fail("BAD_INPUT", `Column: the vapour distillate's flow must be below the total feed${drawn ? " less the side draws" : ""}, ${fmt(Fnet)} mol/s (got ${cspec.value}).`);
  // a decanter returns one liquid entirely: that fixes the reflux, and one specification is left; a column without a
  // condenser or a reboiler has no specification at that end (its energy balance holds, with the stage's duty)
  const need = (hasCondenser && !decanter ? 1 : 0) + (hasReboiler ? 1 : 0) + ds.filter(d => d.free).length;
  if (!hasCondenser) {
    const given = Array.isArray(specs) ? specs : [];
    if (given.length !== need) {
      throw fail("BAD_INPUT", hasReboiler
        ? `Column: a reboiled stripper (no condenser) takes one specification, from boilup_ratio, reboiler_duty, bottoms_rate, distillate_rate (the gas leaving the top); got ${given.length}.`
        : `Column: an absorber or a stripper (no condenser, no reboiler) takes no specification: its products follow from the feeds, the stages and the stage duties; got ${given.map(s => s?.kind).join(", ")}.`);
    }
    const wrong = given.filter(s => ["reflux_ratio", "condenser_duty"].includes(s?.kind));
    if (wrong.length) throw fail("BAD_INPUT", `Column: ${wrong[0].kind} needs a condenser, and this column has none; give boilup_ratio, reboiler_duty, bottoms_rate or distillate_rate.`);
  }
  if (!Array.isArray(specs) && need === 0) specs = [];
  if (!Array.isArray(specs) || specs.length !== need) {
    throw fail("BAD_INPUT", decanter
      ? `Column: with a decanter the reflux is the whole ${refluxLiquid} liquid, so the column takes one specification, from boilup_ratio, reboiler_duty, distillate_rate, bottoms_rate; got ${Array.isArray(specs) ? specs.length : 0}.`
      : `Column: give two specifications (the column's degrees of freedom), from ${CASCADE_SPECS.join(", ")}; got ${Array.isArray(specs) ? specs.length : 0}.`);
  }
  if (decanter && ["reflux_ratio", "condenser_duty", "reflux_rate"].includes(specs[0]?.kind)) throw fail("BAD_INPUT", `Column: with a decanter the reflux is the whole ${refluxLiquid} liquid, so ${specs[0].kind} cannot be given; give boilup_ratio, reboiler_duty, distillate_rate or bottoms_rate.`);
  // the distillate as a share of the feed (proposal 0029, step 2; DWSIM's Feed_Recovery): a distillate flow of value F
  specs = specs.map(s => {
    if (s?.kind !== "distillate_to_feed") return s;
    const v = Number(s.value);
    if (!(v > 0 && v < 1)) throw fail("BAD_INPUT", `Column: distillate_to_feed is the distillate's share of the feed, between 0 and 1, both excluded (got ${JSON.stringify(s.value)}).`);
    return { kind: "distillate_rate", value: v * F, given: { distillate_to_feed: v } };
  });
  const bad = specs.filter(s => !CASCADE_SPECS.includes(s?.kind) && !MESH_SPECS.includes(s?.kind));
  if (bad.length) throw fail("BAD_INPUT", `Column: unknown specification ${bad.map(s => JSON.stringify(s?.kind)).join(", ")}. Known: ${[...CASCADE_SPECS, ...DESIGN_SPECS].join(", ")}.`);
  if (specs.length === 2 && specs[0].kind === specs[1].kind && specs[0].kind !== "product_spec") throw fail("BAD_INPUT", `Column: ${specs[0].kind} is given twice; give two different specifications.`);
  const kinds = specs.map(s => s.kind);
  if (kinds.includes("distillate_rate") && kinds.includes("bottoms_rate")) throw fail("BAD_INPUT", `Column: the distillate and the bottoms flows are not independent (they add up to the feed${drawn ? " less the side draws" : ""}); give one of them with a ratio or a duty.`);
  if (cspec?.kind === "vapour_rate") {
    const Dg = kinds.includes("distillate_rate") ? Number(specs.find(s => s.kind === "distillate_rate").value) : kinds.includes("bottoms_rate") ? Fnet - Number(specs.find(s => s.kind === "bottoms_rate").value) : null;
    if (Dg != null && !(cspec.value < Dg)) throw fail("BAD_INPUT", `Column: the vapour distillate (${fmt(cspec.value)} mol/s) must be smaller than the whole distillate, liquid and vapour (${fmt(Dg)} mol/s): the liquid distillate would be ${fmt(Dg - cspec.value)} mol/s. For no liquid distillate use a partial condenser.`);
  }
  if (kinds.includes("condenser_duty") && kinds.includes("reboiler_duty")) throw fail("BAD_INPUT", "Column: the two duties fix the products only through the small difference of their enthalpies; give one duty with a flow or a ratio.");
  const out = specs.map(s => {
    if (s.kind === "product_spec" && ["temperature", "flow_ratio"].includes(s.target)) {
      // a stage temperature and a ratio of two flows among the MESH equations (proposal 0029, step 5)
      const v = Number(s.value);
      if (!(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: product_spec ${s.target} needs a value above 0 (got ${JSON.stringify(s.value)}).`);
      let srcs;
      if (s.target === "temperature") {
        if (!(Number.isInteger(s.stage) && s.stage >= 0 && s.stage < N)) throw fail("BAD_INPUT", `Column: product_spec temperature needs its stage, 0 to ${N - 1} (got ${JSON.stringify(s.stage)}).`);
        srcs = [s.stage];
      } else {
        const where = f => {
          if (!f || !FLOW_TERMS.includes(f.flow)) throw fail("BAD_INPUT", `Column: product_spec flow_ratio: each flow is one of ${FLOW_TERMS.join(", ")} (got ${JSON.stringify(f)}).`);
          if (f.flow === "side_draw" && !(Number.isInteger(f.draw) && f.draw >= 0 && f.draw < ds.length)) throw fail("BAD_INPUT", `Column: product_spec flow_ratio: a side draw's flow needs the index of a side draw (got ${JSON.stringify(f.draw)}).`);
          if (f.flow === "vapour_distillate" && !vl) throw fail("BAD_INPUT", "Column: product_spec flow_ratio: the vapour distillate is the vapour + liquid condenser's.");
          if (["reflux", "distillate", "vapour_distillate"].includes(f.flow) && !hasCondenser) throw fail("BAD_INPUT", `Column: product_spec flow_ratio: ${f.flow} needs a condenser.`);
          if (f.flow === "boilup" && !hasReboiler) throw fail("BAD_INPUT", "Column: product_spec flow_ratio: the boil-up needs a reboiler.");
          return f.flow === "feed" ? [] : ["reflux", "distillate", "vapour_distillate"].includes(f.flow) ? [0] : ["bottoms", "boilup"].includes(f.flow) ? [N - 1] : [ds[f.draw].stage];
        };
        srcs = [...new Set([...where(s.numerator), ...where(s.denominator)])];
        if (s.numerator.flow === s.denominator.flow && s.numerator.draw === s.denominator.draw) throw fail("BAD_INPUT", "Column: product_spec flow_ratio: the two flows are the same.");
      }
      const prefer = srcs.every(q => q === 0) ? 0 : srcs.every(q => q === N - 1) ? 1 : null;
      return { kind: s.kind, target: s.target, value: v, stage: s.stage ?? null, numerator: s.numerator ?? null, denominator: s.denominator ?? null,
        prefer, srcs, src: srcs.length ? srcs[0] : 0, product: null, draw: null };
    }
    if (s.kind === "product_spec") {
      // a product's specification among the MESH equations (proposal 0028; see PRODUCT_TARGETS)
      const v = Number(s.value), basis = s.basis ?? "mole";
      const products = ["distillate", "bottoms", "side_draw", ...(vl ? ["vapour_distillate"] : [])];
      if (s.target === "component_ratio" && !(Number.isInteger(s.k) && s.k >= 0 && s.k < n && s.k !== s.i)) throw fail("BAD_INPUT", `Column: product_spec component_ratio needs two different components, i and k (got ${JSON.stringify(s)}).`);
      if (!(PRODUCT_TARGETS.includes(s.target) && products.includes(s.product) && Number.isInteger(s.i) && s.i >= 0 && s.i < n && v > 0 && ["mole", "mass"].includes(basis))
        || (!["component_flow", "component_ratio"].includes(s.target) && !(v < 1))) throw fail("BAD_INPUT", `Column: product_spec needs a target (${PRODUCT_TARGETS.join(", ")}), a product (${products.join(", ")}), a component index i, a value above 0 (below 1 for a fraction or a recovery) and a basis "mole" or "mass" (got ${JSON.stringify(s)}).`);
      if (basis === "mass" && !["recovery"].includes(s.target) && !(Array.isArray(s.MW) && s.MW.length === n && s.MW.every(w => w > 0))) throw fail("BAD_INPUT", "Column: product_spec on the mass basis needs the molar masses (MW).");
      if (s.product === "side_draw" && !(Number.isInteger(s.draw) && s.draw >= 0 && s.draw < ds.length)) throw fail("BAD_INPUT", `Column: product_spec on a side draw needs the index of a side draw of given rate (got ${JSON.stringify(s.draw)}).`);
      if (s.product === "distillate" && !hasCondenser) throw fail("BAD_INPUT", "Column: product_spec on the distillate needs a condenser.");
      if (s.product === "bottoms" && !hasReboiler) throw fail("BAD_INPUT", "Column: product_spec on the bottoms needs a reboiler.");
      const prefer = s.product === "bottoms" ? 1 : s.product === "side_draw" ? null : 0;
      const src = s.product === "bottoms" ? N - 1 : s.product === "side_draw" ? ds[s.draw].stage : 0;
      return { kind: s.kind, target: s.target, product: s.product, draw: s.product === "side_draw" ? s.draw : null, i: s.i, k: s.k ?? null, value: v, basis, MW: s.MW ?? null, prefer,
        src, srcs: [src] };
    }
    if (MESH_SPECS.includes(s.kind)) {
      // a product's fraction among the MESH equations (set by specifications.js; see MESH_SPECS)
      const v = Number(s.value);
      if (!(Number.isInteger(s.i) && s.i >= 0 && s.i < n && v > 0 && v < 1 && ["mole", "mass"].includes(s.basis ?? "mole"))) throw fail("BAD_INPUT", `Column: ${s.kind} needs a component index i, a value between 0 and 1 and a basis "mole" or "mass" (got ${JSON.stringify(s)}).`);
      if (s.basis === "mass" && !(Array.isArray(s.MW) && s.MW.length === n && s.MW.every(w => w > 0))) throw fail("BAD_INPUT", `Column: ${s.kind} on the mass basis needs the molar masses (MW).`);
      if (ds.length || !decanter || !hasReboiler) throw fail("NOT_AVAILABLE", `Column: ${s.kind} among the MESH equations is built for a column with a decanter and a reboiler, without side draws.`);
      return { kind: s.kind, i: s.i, value: v, basis: s.basis ?? "mole", MW: s.MW ?? null, startD: Number.isFinite(s.startD) ? s.startD : null };
    }
    const v = Number(s.value);
    if (!Number.isFinite(v)) throw fail("BAD_INPUT", `Column: ${s.kind} needs a number (got ${JSON.stringify(s.value)}).`);
    if (["reflux_ratio", "boilup_ratio", "condenser_duty", "reboiler_duty"].includes(s.kind) && !(v > 0)) throw fail("BAD_INPUT", `Column: ${s.kind} must be above zero (got ${v}).`);
    if (s.kind === "reflux_rate" && !(v > 0)) throw fail("BAD_INPUT", `Column: reflux_rate must be above zero (got ${v}).`);
    if (["distillate_rate", "bottoms_rate"].includes(s.kind) && !(v > 0 && v < Fnet)) throw fail("BAD_INPUT", `Column: ${s.kind} must be between 0 and the total feed${drawn ? " less the side draws" : ""}, ${fmt(Fnet)} mol/s (got ${v}).`);
    return { kind: s.kind, value: v, ...(s.given ? { given: s.given } : {}) };
  });
  // each specification on the end whose variables it holds; a product flow fills the other end
  const TOP = ["reflux_ratio", "condenser_duty", "reflux_rate"], BOTTOM = ["boilup_ratio", "reboiler_duty"];
  const top = out.filter(s => TOP.includes(s.kind)), bottom = out.filter(s => BOTTOM.includes(s.kind));
  if (top.length > 1 || bottom.length > 1) {
    const [a, b] = top.length > 1 ? top : bottom;
    throw fail("BAD_INPUT", `Column: ${a.kind} and ${b.kind} both fix the ${top.length > 1 ? "top" : "bottom"} of the column; give one of them with a product flow or a specification of the other end.`);
  }
  const flow = out.filter(s => !TOP.includes(s.kind) && !BOTTOM.includes(s.kind));
  // a side draw whose rate is found (proposal 0029, step 4): its stage's extra row holds a specification, the one on
  // that draw where given, else one left after the ends
  const drawSlot = new Array(N).fill(null);
  ds.forEach((d, k) => {
    if (!d.free) return;
    const at = flow.findIndex(s => s.kind === "product_spec" && s.product === "side_draw" && s.draw === k);
    if (at >= 0) drawSlot[d.stage] = flow.splice(at, 1)[0];
  });
  // a product specification among the MESH equations goes to its own end where that is free (proposal 0028): the
  // first flow specification preferring this end, else the first with no preference, else the first
  const take = e => {
    let k = flow.findIndex(s => s.prefer === e);
    if (k < 0) k = flow.findIndex(s => s.prefer == null);
    if (k < 0) k = flow.length ? 0 : -1;
    return k < 0 ? undefined : flow.splice(k, 1)[0];
  };
  const slot = [!hasCondenser ? null : decanter ? { kind: "decanter" } : top[0] ?? take(0), !hasReboiler ? null : bottom[0] ?? take(1)];
  ds.forEach(d => { if (d.free && !drawSlot[d.stage]) drawSlot[d.stage] = flow.shift() ?? null; });
  // a found draw left with a product flow while an end took the product specification: they change places, as a product
  // flow fills either end (CHEPTA-Lab R3, decision 2026-12-09-03: a distillate flow and a condenser duty given, the
  // bottoms' glycol flow asked; the reboiler took the bottoms specification, which left the draw the distillate flow)
  ds.forEach(d => {
    const s = d.free ? drawSlot[d.stage] : null;
    if (!s || !["distillate_rate", "bottoms_rate"].includes(s.kind)) return;
    const e = [1, 0].find(k => slot[k]?.kind === "product_spec");
    if (e != null) { drawSlot[d.stage] = slot[e]; slot[e] = s; }
  });
  if (ds.some(d => d.free && !drawSlot[d.stage]) || flow.length) throw fail("BAD_INPUT", "Column: the specifications do not match the degrees of freedom (one per end, one per side draw whose rate is found).");
  if (ds.some(d => d.free && drawSlot[d.stage].kind !== "product_spec")) throw fail("NOT_AVAILABLE", "Column: a side draw whose rate is found among the MESH equations takes a product specification (set by specifications.js).");
  // heat added to the equilibrium stages (W; negative: removed), adiabatic where none is given; the condenser's and the
  // reboiler's duties follow from their specifications
  const Q = new Array(N).fill(0);
  for (const [k, d] of (Array.isArray(duties) ? duties : duties == null ? [] : [null]).entries()) {
    const s = Number(d?.stage), q = Number(d?.Q_W);
    if (!(Number.isInteger(s) && s >= 1 && s <= N)) throw fail("BAD_INPUT", `Column: stage duty ${k + 1}: give its stage, 1 to ${N} (got ${JSON.stringify(d?.stage)}).`);
    if ((s === 1 && hasCondenser) || (s === N && hasReboiler)) throw fail("BAD_INPUT", `Column: stage ${s} is the ${s === 1 ? "condenser" : "reboiler"}; its duty follows from the column's specifications (give ${s === 1 ? "condenser_duty" : "reboiler_duty"} as a specification instead).`);
    if (!Number.isFinite(q)) throw fail("BAD_INPUT", `Column: stage duty ${k + 1} needs a number Q_W (got ${JSON.stringify(d?.Q_W)}).`);
    Q[s - 1] += q;
  }
  return { N, condenser, decanter, vl, cspec, refluxLiquid, feeds: fs, F, Fnet, draws: ds, specs: out, slot, drawSlot, hasCondenser, hasReboiler, Q, pumparounds: pas, subcool };
}

// ---------------------------------------------------------------------------------------------------------------
// The engine

/** Solve a vapour-liquid cascade; see the file header. */
export function solveCascade(opts = {}) {
  // two liquids without a vapour (an extraction): the liquid-liquid cascade, which takes { sys | gammas, n, stages,
  // feeds: [{ stage, flows }], T_K } (stages numbered 1 to N, no condenser or reboiler, no specifications)
  if (opts.phases === "LL") return solveLiquidCascade(opts);
  if (!opts.thermo && !opts.sys) throw fail("BAD_INPUT", "Column: give the property system (sys) and the pressure (P_kPa), or a thermodynamic adapter (thermo).");
  if (!opts.thermo && !(opts.P_kPa > 0)) throw fail("BAD_INPUT", `Column: P_kPa must be a positive number (got ${JSON.stringify(opts.P_kPa)}).`);
  let th = opts.thermo ?? cascadeThermo(opts.sys, opts.P_kPa);
  const n = th.n;
  // design specifications (a purity, a recovery, a component's flow, a stage temperature) or a side draw whose rate is
  // to be found: the outer loop of specifications.js, which calls this solver with ratios and flows
  if (hasDesign(opts)) return solveSpecified(opts, solveCascade, th);
  // pumparounds and draws by share (proposal 0029, steps 4 and 6): their MESH form from a start; cold, the column
  // without them first (cold paths below)
  if (Array.isArray(opts.pumparounds) && opts.pumparounds.length && !opts.__direct) return solvePumparounds(opts, th);
  if (Array.isArray(opts.draws) && opts.draws.some(d => d?.share != null) && !opts.__direct) return solveShares(opts, th);
  const phases = opts.phases ?? "VL";
  // two liquids allowed, and the column did not converge: the column with one liquid on each stage (phases "VL"), whose
  // stability check refuses any stage whose liquid would split; where it converges, every stage holds one stable
  // liquid, so it is a solution of the two-liquid equations too, and their Newton is started from it (CHEPTA-Lab EA-8,
  // 2026-11-20: column 5 of the closed ethyl acetate plant, 14 stages, an absorber that converged with 8, 11 and 13
  // stages and with one liquid on 14, but not from the cold starts with two liquids allowed on 12 or 14). Not for a
  // decanter (its condenser holds two liquids), a trial column of the outer loop (quick), a step of a continuation or
  // the smooth stage's ladder, or a given adapter (the one-liquid column needs the property system)
  if (phases === "VLL" && opts.sys && !opts.thermo && !opts.quick && !opts.homotopy && !opts.epsStep && !opts.condenserFeed && opts.ends?.condenser !== "decanter" && !opts.__oneLiquidStart
    // (nor the product specifications among the MESH equations, solved only from their start: proposal 0028; nor the
    // direct forms of proposal 0029)
    && !(opts.specs ?? []).some(q => q?.kind === "product_spec") && !opts.__direct) {
    try { return solveCascade({ ...opts, __oneLiquidStart: true }); } catch (e) {
      if (e?.code !== "NO_CONVERGENCE") throw e;
      let one;
      try { one = solveCascade({ ...opts, phases: "VL", __oneLiquidStart: true }); } catch (e2) {
        if (!e2?.code || ["NOT_AVAILABLE", "MISSING_DATA", "BAD_INPUT"].includes(e2.code)) throw e2;
        e.message += ` (The same column with one liquid on each stage, phases "VL", as a start: ${e2.code === "PHASE_SPLIT" ? "a second liquid would form there" : "not converged either"}.)`;
        throw e;
      }
      try {
        const r = solveCascade({ ...opts, start: one, __oneLiquidStart: true });
        return { ...r, solver: { ...r.solver, start: `the same column with one liquid on each stage (phases "VL", every stage's liquid stable), then two liquids allowed: ${r.solver?.start ?? "Newton"}`,
          tried: [...(r.solver?.tried ?? []), `the cold starts with two liquids allowed: not converged; the column with one liquid on each stage: converged (${one.iterations} iterations), its answer the start`] } };
      } catch (e3) {
        if (e3?.code !== "NO_CONVERGENCE") throw e3;
        e.message += " (The same column with one liquid on each stage converged, every stage's liquid stable, but the two-liquid equations did not converge from it.)";
        throw e;
      }
    }
  }
  const inp = checkInput({ ...opts, phases }, n);
  // a second liquid that bypassed the stages into the decanter (proposal 0024, (b), feed_second_liquid "top"): the
  // decanter's feed, split there with the condensate; it counts in the feed and in what leaves as products
  const cf = opts.condenserFeed ?? null;
  if (cf) {
    if (!inp.decanter) throw fail("BAD_INPUT", "Column: a feed into the condenser is built only for a decanter (a bypassed second liquid).");
    if (!Array.isArray(cf.flows) || cf.flows.length !== n || cf.flows.some(v => !(v >= 0)) || !Number.isFinite(cf.H_W)) throw fail("BAD_INPUT", `Column: the decanter's feed needs ${n} component flows, none negative, and its enthalpy flow H_W.`);
    inp.F += sum(cf.flows); inp.Fnet += sum(cf.flows);
  }
  const stageForm = opts.twoLiquidStage ?? "split";
  if (!TWO_LIQUID_STAGES.includes(stageForm)) throw fail("BAD_INPUT", `Column: two_liquid_stage must be ${TWO_LIQUID_STAGES.map(v => `"${v}"`).join(" or ")} (got ${JSON.stringify(opts.twoLiquidStage)}).`);
  if (phases === "VLL" && !th.twoLiquids) {
    if (!opts.sys) throw fail("BAD_INPUT", "Column: two liquids on the stages need the property system (sys), or an adapter made by twoLiquidThermo.");
    th = twoLiquidThermo(th, opts.sys, { smooth: stageForm === "smooth", ...(opts.stableReuse === false ? { reuse: false } : {}) });
  }
  if (th.smooth && !opts.epsStep) {
    // the smooth two-liquid stage (proposal 0024, (c)): solved with the largest smoothing parameter, then with each
    // smaller one from the last solution; the last is the final value (SMOOTH_EPS)
    let prev = opts.start ?? null, r = null;
    const ladder = [];
    for (const e of SMOOTH_EPS) {
      th.setEps(e);
      try {
        r = solveCascade({ ...opts, thermo: th, start: prev, epsStep: e === SMOOTH_EPS[SMOOTH_EPS.length - 1] ? "final" : "intermediate" });
      } catch (err) {
        if (err?.code === "NO_CONVERGENCE" && ladder.length) {
          err.message = `${err.message} (The smooth two-liquid stage: solved with eps ${ladder.map(q => q.eps).join(", ")}; not with eps ${e}.)`;
        }
        throw err;
      }
      ladder.push({ eps: e, iterations: r.iterations, start: r.solver.start });
      prev = r;
    }
    return { ...r, iterations: sum(ladder.map(q => q.iterations)), solver: { ...r.solver, two_liquid_stage: { formulation: "smooth", eps: SMOOTH_EPS[SMOOTH_EPS.length - 1], steps: ladder,
      check: r.solver.two_liquid_check } } };
  }
  const { N, F, feeds, slot, hasCondenser, hasReboiler, Q: QJ } = inp;
  // a decanter is a total condenser (no vapour leaves) whose liquid splits: stage 1's l holds the reflux liquid, its v
  // the distillate liquid, both at the reflux's bubble point and of equal activities. Without a condenser stage 1 is an
  // equilibrium stage whose vapour leaves the column (the top product); without a reboiler stage N is one whose liquid
  // leaves it (the bottom product)
  const total = inp.condenser === "total" || inp.condenser === "decanter", decanter = inp.decanter;
  // the vapour + liquid condenser (proposal 0026): stage 1 an equilibrium stage, as with a partial condenser, whose
  // vapour v_i1 is the vapour distillate and whose liquid is split, with one composition, into the reflux l_i1 and the
  // liquid distillate r l_i1 (ChemSep's ratio r = U1 / L1 of a liquid side stream, The ChemSep Book, section 13.2.1).
  // r is one more unknown of stage 1 and the condenser's own specification one more row: every stage then holds 2C + 2
  // variables, the last slot r on stage 1 and, on every other stage, a slot held at 1 by the row u - 1 = 0 (its step
  // is zero), so that the Jacobian keeps its block-tridiagonal form with one block size
  const vl = inp.vl, cspec = inp.cspec;
  const endOf = j => (j === 0 && hasCondenser ? 0 : j === N - 1 && hasReboiler ? 1 : null);
  // nonvolatile components (proposal 0009, step 5) stay in the liquid: a bottom product smaller than their feed, or a
  // top product that takes more than the volatile feed, would leave no liquid to hold them
  const nonvol = th.nonvolatile ?? null;
  if (nonvol) {
    const nv = nonvol;
    const Fnv = sum(feeds.map(f => sum(f.flows.filter((_, i) => nv[i]))));
    const get = k => inp.specs.find(s => s.kind === k)?.value;
    const B = get("bottoms_rate") ?? (get("distillate_rate") != null ? inp.Fnet - get("distillate_rate") : null);
    const nvNames = th.names.filter((_, i) => nv[i]).join(", ");
    if (B != null && !(B > Fnv)) {
      throw fail("BAD_INPUT", `Column: ${nvNames} ${nv.filter(Boolean).length > 1 ? "are" : "is"} nonvolatile and leave${nv.filter(Boolean).length > 1 ? "" : "s"} with the bottoms (${fmt(Fnv)} mol/s), so the bottoms must be larger than that; asked for ${fmt(B)} mol/s, which would boil the bottom stage dry. Take a larger bottoms flow (or a smaller distillate).`);
    }
  }
  // one more slot per stage where the vapour + liquid condenser's ratio r or a side draw's rate is a variable (proposal
  // 0029, step 4: the rate / F of a draw found for a specification, on its own stage); held at 1 elsewhere
  const freeAt = new Array(N).fill(null);
  for (const d of inp.draws) if (d.free) freeAt[d.stage] = d;
  const auxOn = vl || freeAt.some(Boolean);
  const auxActive = j => (j === 0 && vl) || !!freeAt[j];
  const m = 2 * n + 1 + (auxOn ? 1 : 0), nv = N * m;
  const fJ = Array.from({ length: N }, () => new Array(n).fill(0)), HF = QJ.slice();   // feeds' enthalpy and stage duties
  for (const f of feeds) { f.flows.forEach((v, i) => { fJ[f.stage][i] += v; }); HF[f.stage] += f.H_W; }
  let Ftot = inp.Fnet;   // what leaves as distillate and bottoms: the feeds less the side draws
  if (cf) { cf.flows.forEach((v, i) => { fJ[0][i] += v; }); HF[0] += cf.H_W; }
  const scaleE = F * H_SCALE;
  const UJ = new Array(N).fill(0), WJ = new Array(N).fill(0);   // liquid and vapour side draws of given rate, mol/s
  for (const d of inp.draws) if (!d.free && d.share == null) (d.phase === "liquid" ? UJ : WJ)[d.stage] += d.rate;
  // draws given as a share s of the stage's liquid or vapour (proposal 0029, step 4): U = s (L + U), so U = s / (1 - s) L
  const shareL = new Array(N).fill(0), shareV = new Array(N).fill(0);
  for (const d of inp.draws) if (d.share != null) (d.phase === "liquid" ? shareL : shareV)[d.stage] += d.share / (1 - d.share);
  // the stages whose draw rate is a function of their own variables: what leaves as distillate and bottoms depends on them
  const dynStages = [...new Set(inp.draws.filter(d => d.free || d.share != null).map(d => d.stage))];
  // pumparounds (proposal 0029, step 6): the liquid drawn from each stage, and what each stage receives
  const PA = inp.pumparounds, Upa = new Array(N).fill(0);
  for (const q of PA) Upa[q.from] += q.rate;
  const paScale = opts.__paScale ?? 1;   // the cold path brings the pumparounds' rates up in steps (see solveCascade)
  const subcool = inp.subcool;
  const anyDraw = inp.draws.length > 0;
  // the product specifications among the MESH equations (proposal 0028): each component's total feed (for a
  // recovery), and the rows that read another stage than their own end (the band of the Newton matrix reaches it)
  const feedTotal = Array.from({ length: n }, (_, i) => sum(fJ.map(f => f[i])));
  const endStage = e => (e === 0 ? 0 : N - 1);
  // the rows that read a stage other than their own and its neighbours (proposal 0028; generalized for proposal 0029):
  // { stage, rows, src }: a specification on an end that reads a distant stage, the product flow written on the other
  // end where draw rates are variables (B = F - D - draws), a found draw's specification on another product, and the
  // stage a pumparound returns to (its material and energy rows read the stage it draws from)
  const nonlocal = [];
  const addNL = (stage, rows, src) => { if (Math.abs(src - stage) > 1) nonlocal.push({ stage, rows, src }); };
  [0, 1].forEach(e => {
    const sp = slot[e];
    if (!sp) return;
    if (sp.kind === "product_spec") for (const q of sp.srcs ?? [sp.src]) addNL(endStage(e), [2 * n], q);
    if ((e === 1 && sp.kind === "distillate_rate") || (e === 0 && sp.kind === "bottoms_rate")) for (const q of dynStages) addNL(endStage(e), [2 * n], q);
  });
  freeAt.forEach((d, j) => { if (d) for (const q of inp.drawSlot[j].srcs ?? [inp.drawSlot[j].src]) addNL(j, [2 * n + 1], q); });
  for (const q of PA) addNL(q.to, [...Array.from({ length: n }, (_, i) => i), 2 * n], q.from);
  // the MESH forms solved only from a given start: product specifications (proposal 0028), and, from solveCascade's
  // cold paths, a column with draws by share or pumparounds (proposal 0029)
  const general = inp.specs.some(q => q.kind === "product_spec") || !!opts.__direct;

  // ---- one stage's properties from its variables
  function props(j, u) {
    const o = j * m, l = [], v = [];
    for (let i = 0; i < n; i++) { l.push(u[o + i]); v.push(u[o + n + i]); }
    const T = u[o + 2 * n];
    const L = sum(l), V = sum(v);
    const r = auxOn ? u[o + 2 * n + 1] : 0;   // stage 1 of a vapour + liquid condenser: U1 / L1; a found draw's stage: its rate / F; elsewhere the slot held at 1
    const x = l.map(a => Math.max(a, 0) / L);
    let y, K, xd = null, Kr = null, Kd = null, hD = null;
    if (j === 0 && total) {
      // the bubble vapour of the condenser's liquid (K may depend on y with a non-ideal vapour)
      y = x.slice();
      // a decanter's reflux is one of its two liquids: with the smooth stage, its one-liquid K-values (the smooth
      // equations of a liquid on the binodal would put a smoothed second liquid beside it)
      const thK = decanter && th.smooth ? th.base : th;
      for (let k = 0; k < 50; k++) {
        K = thK.lnK(x, y, T, j).map(Math.exp);
        const w = x.map((xi, i) => K[i] * xi), s = sum(w), yn = w.map(a => a / s);
        const ch = Math.max(...yn.map((a, i) => Math.abs(a - y[i])));
        y = yn;
        if (ch < 1e-14) break;
      }
      if (decanter) {
        // the two liquids of the decanter, each with its own (one-liquid) K-values at the same vapour
        xd = v.map(a => Math.max(a, 0) / V);
        Kr = th.base.lnK(x, y, T).map(Math.exp); Kd = th.base.lnK(xd, y, T).map(Math.exp);
        hD = th.base.hL(xd, T);
      }
    } else {
      y = v.map(a => Math.max(a, 0) / V);
      // the vapour + liquid condenser holds one liquid (proposal 0026): with two liquids on the stages, its own
      // one-liquid K-values; a second liquid there is refused after the solve
      K = (j === 0 && vl && th.twoLiquids ? th.base : th).lnK(x, y, T, j).map(Math.exp);
    }
    // (a subcooled total condenser: its liquid, the reflux and the distillate, leaves dT below the bubble point T)
    const hL = (j === 0 && ((decanter && th.smooth) || (vl && th.twoLiquids)) ? th.base : th).hL(x, j === 0 && subcool ? T - subcool : T, j), hV = j === 0 && total ? null : th.hV(y, T);
    if (!(Number.isFinite(hL) && (hV === null || Number.isFinite(hV)) && K.every(Number.isFinite))) throw fail("NO_CONVERGENCE", "Column: a property is not finite at a trial point.");
    if (decanter && j === 0 && !(Number.isFinite(hD) && Kd.every(Number.isFinite))) throw fail("NO_CONVERGENCE", "Column: a property is not finite at a trial point.");
    const fr = freeAt[j];
    const U = j === 0 && vl ? r * L : UJ[j] + shareL[j] * L + (fr?.phase === "liquid" ? r * F : 0);
    const W = WJ[j] + shareV[j] * V + (fr?.phase === "vapour" ? r * F : 0);
    return { l, v, T, L, V, x, y, K, hL, hV, xd, Kr, Kd, hD, r, U, W, Upa: Upa[j] * paScale };
  }

  // ---- the residuals of stage j (scaled), from the properties of j - 1, j, j + 1
  // the bottoms' fraction among the MESH equations (MESH_SPECS; proposal 0025, step 2), on the reboiler's row (a
  // decanter's rows are all taken), from the reboiler's own liquid: the Jacobian stays block-tridiagonal
  function specFraction(s, p) {
    const w = s.basis === "mass" ? p.l.map((v, i) => v * s.MW[i]) : p.l;
    return Math.max(w[s.i], 1e-300 * F) / sum(w);
  }
  // a product's component flows (proposal 0028), from the properties q of the stage that delivers it
  function productFlows(s, q) {
    if (s.product === "bottoms") return q.l;
    if (s.product === "vapour_distillate") return q.v;
    if (s.product === "distillate") return vl ? q.l.map(a => a * q.r) : q.v;
    const d = inp.draws[s.draw];
    return (d.phase === "liquid" ? q.x : q.y).map(a => a * drawRate(d, q));
  }
  // a side draw's rate, from the properties q of its stage (given, by share, or found)
  function drawRate(d, q) {
    if (d.free) return q.r * F;
    if (d.share != null) return d.share / (1 - d.share) * (d.phase === "liquid" ? q.L : q.V);
    return d.rate;
  }
  // what leaves as distillate and bottoms: the feeds less the side draws (some of them functions of their stages)
  const ftotOf = PP => (dynStages.length && PP ? inp.Fnet - sum(inp.draws.filter(d => d.free || d.share != null).map(d => drawRate(d, PP[d.stage]))) : Ftot);
  // one of the column's flows (proposal 0029, step 5: flow_ratio), from the stages' properties
  // (PP the whole profile; where a row reads only its own stage, q: that stage's properties)
  function flowOf(f, PP, q) {
    const at = j => PP?.[j] ?? q, p0 = at(0), pN = at(N - 1);
    switch (f.flow) {
      case "reflux": return p0.L;
      case "distillate": return vl ? p0.V + p0.U : p0.V;
      case "vapour_distillate": return p0.V;
      case "bottoms": return pN.L;
      case "boilup": return pN.V;
      case "feed": return F;
      default: return drawRate(inp.draws[f.draw], at(inp.draws[f.draw].stage));
    }
  }
  function productResidual(s, q, PP) {
    if (s.target === "temperature") return Math.log(q.T / s.value);
    if (s.target === "flow_ratio") return Math.log(flowOf(s.numerator, PP, q) / flowOf(s.denominator, PP, q) / s.value);
    const f = productFlows(s, q), i = s.i;
    if (s.target === "component_ratio") {
      const w = s.basis === "mass" ? s.MW : null;
      return Math.log(Math.max(f[i], 1e-300 * F) * (w ? w[i] : 1) / (Math.max(f[s.k], 1e-300 * F) * (w ? w[s.k] : 1)) / s.value);
    }
    const fi = Math.max(f[i], 1e-300 * F);
    if (s.target === "recovery") return Math.log(fi / (s.value * feedTotal[i]));
    if (s.target === "component_flow") return Math.log((s.basis === "mass" ? fi * s.MW[i] / 1000 : fi) / s.value);
    const w = s.basis === "mass" ? f.map((v, k) => v * s.MW[k]) : f;
    return Math.log((s.basis === "mass" ? fi * s.MW[i] : fi) / sum(w) / s.value);
  }
  function specResidual(s, p, end, PP) {
    // stage 1: V holds the distillate (with the vapour + liquid condenser: the vapour distillate, and the whole
    // distillate is U1 + V1); stage N: L is the bottoms
    const D = vl && end === 0 ? p.V + p.U : p.V, B = p.L;
    switch (s.kind) {
      case "bottoms_fraction": return Math.log(specFraction(s, p) / s.value);
      case "product_spec": return productResidual(s, s.src === endStage(end) ? p : PP[s.src], PP);
      case "reflux_rate": return (p.L - s.value) / F;
      // with the vapour + liquid condenser the reflux over the liquid distillate, L1 / U1 (the maintainer, 2026-11-18,
      // answer 2: DWSIM's stream ratio and IDAES's reflux_ratio)
      case "reflux_ratio": return (p.L - s.value * (vl ? p.U : D)) / F;
      case "boilup_ratio": return (p.V - s.value * B) / F;
      case "distillate_rate": return end === 0 ? (D - s.value) / F : (B - (ftotOf(PP) - s.value)) / F;
      case "bottoms_rate": return end === 0 ? (D - (ftotOf(PP) - s.value)) / F : (B - s.value) / F;
      default: return null;   // the duties: in the energy balance
    }
  }
  // a pumparound's return to its stage: its liquid (the composition of the stage it is drawn from) and its enthalpy,
  // drawn at that stage's temperature and cooled by the duty, or brought to the return temperature
  const paReturn = (q, PP) => { const s = PP[q.from], R = q.rate * paScale;
    return { R, x: s.x, H: q.return_T_K != null ? R * th.hL(s.x, q.return_T_K, q.from) : R * s.hL + q.Q_W * paScale }; };
  function energyIn(j, pa, p, pb, PP = null) {
    let e = HF[j];
    if (pa) e += pa.L * pa.hL;
    if (pb) e += pb.V * pb.hV;
    if (PA.length && PP) for (const q of PA) if (q.to === j) e += paReturn(q, PP).H;
    e -= j === 0 && decanter ? p.L * p.hL + p.V * p.hD : j === 0 && total ? (p.L + p.V) * p.hL : (p.L + p.U + p.Upa) * p.hL + (p.V + p.W) * p.hV;
    return e;   // W: in - out, before any duty
  }
  function stageResidual(j, pa, p, pb, out, at, PP = null) {
    // (the ends' energy rows, or their specifications, below; endOf(j) is null for every equilibrium stage)
    const rl = 1 + (p.U + p.Upa) / p.L, rv = 1 + p.W / p.V;   // 1 on a stage without a side draw
    if (auxOn) out[at + 2 * n + 1] = j === 0 && vl ? condenserRow(p) : freeAt[j] ? drawRow(j, p, PP) : p.r - 1;
    const back = PA.length && PP ? PA.filter(q => q.to === j).map(q => paReturn(q, PP)) : [];
    for (let i = 0; i < n; i++) {
      out[at + i] = (rl * p.l[i] + rv * p.v[i] - (pa ? pa.l[i] : 0) - (pb ? pb.v[i] : 0) - fJ[j][i] - sum(back.map(b => b.R * b.x[i]))) / F;
    }
    if (j === 0 && decanter) {
      // the reflux and the distillate in equilibrium with one vapour (equal activities), the reflux at its bubble point
      for (let i = 0; i < n; i++) out[at + n + i] = p.Kr[i] * p.x[i] - p.Kd[i] * p.xd[i];
      out[at + 2 * n] = sum(p.K.map((k, i) => k * p.x[i])) - 1;
      return;
    }
    if (j === 0 && total) {
      for (let i = 0; i < n - 1; i++) out[at + n + i] = (p.l[i] * p.V - p.v[i] * p.L) / (p.L + p.V) / F;
      out[at + 2 * n - 1] = sum(p.K.map((k, i) => k * p.x[i])) - 1;
    } else {
      for (let i = 0; i < n; i++) out[at + n + i] = (p.K[i] * p.x[i] * p.V - p.v[i]) / F;
    }
    const end = endOf(j);
    let h;
    if (end === null) h = energyIn(j, pa, p, pb, PP) / scaleE;
    else {
      const s = slot[end];
      if (s.kind === "condenser_duty") h = (energyIn(j, pa, p, pb, PP) - s.value) / scaleE;
      else if (s.kind === "reboiler_duty") h = (energyIn(j, pa, p, pb, PP) + s.value) / scaleE;
      else h = specResidual(s, p, end, PP);
    }
    out[at + 2 * n] = h;
  }
  // a found draw's row (proposal 0029, step 4): the specification its stage holds (specifications.js sets it)
  function drawRow(j, p, PP) {
    const s = inp.drawSlot[j];
    return productResidual(s, s.src === j ? p : PP?.[s.src] ?? p, PP);
  }
  // the vapour + liquid condenser's own row (proposal 0026): T_1 = T given, V_1 = V given, or V_1 = s (V_1 + U_1)
  function condenserRow(p) {
    if (cspec.kind === "T_K") return (p.T - cspec.value) / 100;
    if (cspec.kind === "vapour_rate") return (p.V - cspec.value) / F;
    return (p.V - cspec.value * (p.V + p.U)) / F;
  }
  const condenserError = p => (cspec.kind === "T_K" ? Math.abs(p.T - cspec.value) / cspec.value
    : cspec.kind === "vapour_rate" ? Math.abs(p.V - cspec.value) / cspec.value : Math.abs(p.V / (p.V + p.U) - cspec.value) / cspec.value);
  const residualOf = P => {
    const r = new Float64Array(nv);
    for (let j = 0; j < N; j++) stageResidual(j, P[j - 1], P[j], P[j + 1], r, j * m, P);
    return r;
  };
  const allProps = u => Array.from({ length: N }, (_, j) => props(j, u));
  const norm = r => Math.sqrt(r.reduce((a, b) => a + b * b, 0));

  // central differences (forward where a flow would turn negative): near a pinch the Jacobian is nearly singular, and
  // the error of forward differences (about 1e-8) is enough to turn the Newton step away from the solution
  // (a product specification that reads another stage than its end's: the band reaches that stage, and that row is
  // differentiated with the stage it reads; proposal 0028)
  const bandW = Math.max(2 * m - 1, ...nonlocal.map(q => (Math.abs(q.src - q.stage) + 1) * m));
  const needsPP = nonlocal.length > 0 || PA.length > 0 || dynStages.length > 0;
  const withStage = (P, j, q) => { const Q = P.slice(); Q[j] = q; return Q; };
  function jacobian(u, P) {
    const B = bandMatrix(nv, bandW, bandW), tp = new Float64Array(m), tm = new Float64Array(m);
    for (let j = 0; j < N; j++) {
      const o = j * m;
      for (let k = 0; k < m; k++) {
        // the slot held at 1 (vapour + liquid condenser, stages below the condenser): its own row only
        if (auxOn && !auxActive(j) && k === 2 * n + 1) { B.a[bandAt(B, o + k, o + k)] = 1; continue; }
        const uk = u[o + k], isT = k === 2 * n;
        const h = isT ? 1e-4 * Math.max(1, Math.abs(uk)) / 300 : 1e-5 * Math.abs(uk) + 1e-13 * F;
        const back = isT || uk - h > 0;
        const w = u.slice(); w[o + k] = uk + h;
        const pp = props(j, w), up = w[o + k];
        let pm = null, um = uk;
        if (back) { w[o + k] = uk - h; pm = props(j, w); um = w[o + k]; }
        const Pp = needsPP ? withStage(P, j, pp) : null, Pm = needsPP && pm ? withStage(P, j, pm) : null;
        for (let jj = Math.max(0, j - 1); jj <= Math.min(N - 1, j + 1); jj++) {
          const at = q => [jj - 1 === j ? q : P[jj - 1], jj === j ? q : P[jj], jj + 1 === j ? q : P[jj + 1]];
          stageResidual(jj, ...at(pp), tp, 0, Pp);
          if (pm) stageResidual(jj, ...at(pm), tm, 0, Pm);
          else for (let e = 0; e < m; e++) tm[e] = P.res[jj * m + e];
          for (let e = 0; e < m; e++) B.a[bandAt(B, jj * m + e, o + k)] = (tp[e] - tm[e]) / (up - um);
        }
        // the specification rows that read stage j from a distant end: only their end row depends on it
        for (const q of nonlocal) {
          if (q.src !== j) continue;
          const jj = q.stage;
          stageResidual(jj, P[jj - 1], P[jj], P[jj + 1], tp, 0, Pp);
          if (pm) stageResidual(jj, P[jj - 1], P[jj], P[jj + 1], tm, 0, Pm);
          for (const e of q.rows) B.a[bandAt(B, jj * m + e, o + k)] = (tp[e] - (pm ? tm[e] : P.res[jj * m + e])) / (up - um);
        }
        // a product specification on a trace (a gas in the bottoms, 1e-17 mol/s) is a logarithm of its flow: over a step
        // far larger than the flow its slope would be lost, so that row takes a step of the flow's own size
        // (docs/decisions/2026-12-22-03-rigorous-column-more-gas.md)
        if (isT || !(uk > 0 && h > 1e-2 * uk)) continue;
        [0, 1].forEach(e => {
          const s = slot[e];
          if (s?.kind !== "product_spec" || !s.srcs.includes(j) || !PRODUCT_TARGETS.includes(s.target)) return;
          const at = d => { w[o + k] = uk * (1 + d); return productResidual(s, props(j, w)); };
          B.a[bandAt(B, endStage(e) * m + 2 * n, o + k)] = (at(1e-5) - at(-1e-5)) / (2e-5 * uk);
        });
      }
    }
    return B;
  }

  // ---- residuals by group, unscaled, for the result and the convergence test
  function groups(P) {
    const g = { material: 0, equilibrium: 0, summation: 0, energy: 0, specifications: 0 }, tmp = new Float64Array(m);
    const stageRes = [];
    for (let j = 0; j < N; j++) {
      const p = P[j], pa = P[j - 1], pb = P[j + 1];
      stageResidual(j, pa, p, pb, tmp, 0, P);
      const mat = Math.max(...Array.from(tmp.slice(0, n), Math.abs)) * F;
      let eq, su;
      if (j === 0 && decanter) {
        eq = Math.max(...p.x.map((xi, i) => Math.abs(p.Kr[i] * xi - p.Kd[i] * p.xd[i])));
        su = Math.abs(sum(p.K.map((k, i) => k * p.x[i])) - 1);
      } else if (j === 0 && total) {
        eq = Math.max(0, ...p.l.slice(0, n - 1).map((li, i) => Math.abs(li / p.L - p.v[i] / p.V)));
        su = Math.abs(sum(p.K.map((k, i) => k * p.x[i])) - 1);
      } else {
        eq = Math.max(...p.K.map((k, i) => Math.abs(p.v[i] / p.V - k * p.x[i])));
        su = Math.max(Math.abs(sum(p.x) - 1), Math.abs(sum(p.y) - 1));
      }
      const end = endOf(j);
      const s = end === null ? null : slot[end];
      const en = end === null || s.kind.endsWith("_duty") ? Math.abs(tmp[2 * n]) * scaleE : 0;
      if (s && MESH_SPECS.includes(s.kind)) g.specifications = Math.max(g.specifications, Math.abs(tmp[2 * n]));
      else if (s && !s.kind.endsWith("_duty") && s.kind !== "decanter") g.specifications = Math.max(g.specifications, Math.abs(tmp[2 * n]) * F / Math.max(Math.abs(s.value) * (s.kind.endsWith("_ratio") ? (end === 0 ? (vl ? p.U : p.V) : p.L) : 1), 1e-300));
      if (s?.kind.endsWith("_duty")) g.specifications = Math.max(g.specifications, Math.abs(tmp[2 * n]) * scaleE / s.value);
      if (vl && j === 0) g.specifications = Math.max(g.specifications, condenserError(p));
      if (freeAt[j]) g.specifications = Math.max(g.specifications, Math.abs(tmp[2 * n + 1]));
      g.material = Math.max(g.material, mat); g.equilibrium = Math.max(g.equilibrium, eq);
      g.summation = Math.max(g.summation, su); g.energy = Math.max(g.energy, en);
      stageRes.push({ material_mol_s: mat, equilibrium: eq, summation: su, energy_W: en });
    }
    return { g, stageRes };
  }
  const limits = { material: TOLERANCES.material * F, energy: TOLERANCES.energy * scaleE, equilibrium: TOLERANCES.equilibrium,
    summation: TOLERANCES.summation, specifications: TOLERANCES.specifications };
  const meets = g => Object.keys(limits).every(k => g[k] <= limits[k]);

  // ---- Newton's method with a guarded step
  function newton(u0, { dTmax, maxIt, patient = false, early = false }) {
    let u = Float64Array.from(u0), P;
    // a start outside the property records (or with a property not finite) is a failed attempt, not an error
    try { P = allProps(u); } catch (e) { if (!e?.code) throw e; return { u, P: null, iterations: 0, converged: false, why: `the start left the property records (${e.message})` }; }
    P.res = residualOf(P);
    let nr = norm(P.res), it = 0, stalls = 0;
    const n0 = nr;
    for (; it <= maxIt; it++) {
      checkTime();   // a flowsheet's time limit (solver.timeLimit_s; proposal 0027)
      if (meets(groups(P).g)) return { u, P, iterations: it, converged: true };
      if (it === maxIt) break;
      // Newton converges fast near a solution: no thousandfold fall in PATIENCE iterations means it is far from one
      // (early: a trial column started from its neighbour either converges at once or is started afresh)
      if (early && it === 4 && nr > 0.1 * n0) return { u, P, iterations: it, converged: false, why: `the residual fell only from ${fmt(n0)} to ${fmt(nr)} in 4 iterations` };
      if (patient && it === PATIENCE && nr > 1e-3 * n0) return { u, P, iterations: it, converged: false, why: `the residual fell only from ${fmt(n0)} to ${fmt(nr)} in ${PATIENCE} iterations` };
      // a property that fails between the stages' variables (a three-phase flash that does not converge) ends this
      // attempt, not the column: the next start or the continuation may avoid it
      let J;
      try { J = jacobian(u, P); } catch (e) { if (!e?.code) throw e; return { u, P, iterations: it, converged: false, why: `a property failed while the Jacobian was formed (${e.message})` }; }
      // the step in the logarithms of the component flows (and in T): a trace flow can fall by orders of magnitude
      // and never turns negative; the columns of the Jacobian are scaled by the flows, d r / d ln u = u d r / d u
      for (let c = 0; c < nv; c++) {
        if (c % m === 2 * n) continue;
        for (let r = Math.max(0, c - J.ku); r <= Math.min(nv - 1, c + J.kl); r++) J.a[bandAt(J, r, c)] *= u[c];
      }
      const du = bandSolve(J, P.res.map(v => -v));
      if (!du) return { u, P, iterations: it, converged: false, why: "the Jacobian is singular" };
      let lam = 1;
      for (let j = 0; j < N; j++) { const dT = Math.abs(du[j * m + 2 * n]); if (dT * lam > dTmax) lam = dTmax / dT; }
      let best = null;
      for (let h = 0; h < 12; h++, lam /= 2) {
        const w = Float64Array.from(u);
        for (let k = 0; k < nv; k++) {
          const isT = k % m === 2 * n;
          w[k] = isT ? u[k] + lam * du[k] : u[k] * Math.exp(Math.max(-LN_STEP, Math.min(LN_STEP, lam * du[k])));
        }
        let Pw, nw;
        try { Pw = allProps(w); Pw.res = residualOf(Pw); nw = norm(Pw.res); } catch { nw = Infinity; }
        if (!(nw < Infinity)) continue;
        if (!best || nw < best.nw) best = { w, Pw, nw };
        if (nw < nr) break;
      }
      if (!best) return { u, P, iterations: it, converged: false, why: "every trial step left the range of the property records" };
      if (!(best.nw < nr)) { stalls += 1; if (stalls > 4) return { u, P, iterations: it, converged: false, why: "the residual stopped falling" }; } else stalls = 0;
      u = best.w; P = best.Pw; nr = best.nw;
    }
    return { u, P, iterations: it, converged: false, why: maxIt === cap ? `it stopped at its iteration limit (maxIterations = ${cap})` : `${maxIt} iterations were not enough` };
  }

  // ---- the start; maxIterations (optional) caps the Newton iterations of every attempt, and a column that reaches it
  // is not converged (W7's case E4)
  const cap = opts.maxIterations == null ? Infinity : Number(opts.maxIterations);
  if (!(cap >= 1 && Number.isInteger(cap) || cap === Infinity)) throw fail("BAD_INPUT", `Column: maxIterations must be a whole number of 1 or more (got ${JSON.stringify(opts.maxIterations)}).`);
  const tried = [], clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let t0 = clock();
  const took = () => { const t = clock(), d = t - t0; t0 = t; return `${Math.round(d)} ms`; };
  let result = null;
  const startU = opts.start && Array.isArray(opts.start.stages) && opts.start.stages.length === N && opts.start.stages.every(s => s.l?.length === n && s.v?.length === n)
    ? Float64Array.from(opts.start.stages.flatMap((s, j) => [...s.l.map(a => a * 1), ...s.v, s.T_K,
      ...(auxOn ? [j === 0 && vl ? (s.U_mol_s ?? 0.5 * s.L_mol_s) / s.L_mol_s
        // a found draw's rate: the start's draw from that stage, else the guess given with the draw
        : freeAt[j] ? Math.max((freeAt[j].phase === "liquid" ? s.U_mol_s : s.W_mol_s) ?? freeAt[j].rate ?? 0.05 * F, 1e-9 * F) / F : 1] : [])])) : null;
  // a liquid with ions: its own unknowns and starts (./ion-stages.js); the answer comes back in this engine's form
  let ionResiduals = null;
  if (th.ions) {
    const r = solveIonStages({ ions: th.ions, P: th.P_kPa, inp, fJ, HF, start: startU ? opts.start.stages : null, startOnly: general, quick: !!opts.quick || !!opts.startEarly && general, cap, paScale, band: { bandMatrix, bandAt, bandSolve } });
    tried.push(...r.tried);
    if (r.answer) { result = { P: r.answer, u: null, iterations: r.iterations, start: r.start }; ionResiduals = r.residuals; }
    else if (!general) throw ionsNotConverged(r, th, inp);
  } else if (startU) {
    // a trial column of the specifications' outer loop (quick), or a restart from the block's last answer in a flowsheet
    // (startEarly; proposal 0027): Newton gives up early, then the cold starts below run as without a start
    const quick = !!opts.quick || !!opts.startEarly;
    const r = newton(startU, { dTmax: 20, maxIt: quick ? Math.min(20, cap) : cap < Infinity ? cap : 40, patient: quick || general, early: quick });
    tried.push(`Newton from the previous solution (${r.iterations} iterations, ${took()}${r.converged ? "" : `: ${r.why}`})`);
    if (r.converged) result = { ...r, start: "previous solution" };
  }
  // product specifications among the MESH equations (proposal 0028) are solved only from a start: the cold starts and
  // the continuation cannot hold a purity (The ChemSep Book, section 13.5), so specifications.js's outer loop takes over
  if (general && !result) {
    throw fail("NO_CONVERGENCE", `Column: the product specifications among the MESH equations did not converge from the start given. Tried: ${tried.join("; ") || "no start profile was given"}.`, { tried });
  }
  let cold = null;
  const slow = [];
  // a product's fraction among the MESH equations fixes no product flow for the start: the bubble-point starts take the
  // distillate the outer loop would start from (startD, specifications.js estimateDistillate); the entrainer start its
  // own, from the decanter's lever rule (entrainerStart)
  const meshSpec = inp.specs.find(s => MESH_SPECS.includes(s.kind)) ?? null;
  const inpStart = meshSpec ? { ...inp, specs: [...inp.specs.filter(s => s !== meshSpec), { kind: "distillate_rate", value: meshSpec.startD ?? 0.5 * inp.Fnet }] } : inp;
  // the entrainer start of a decanter (proposal 0025, step 1; entrainerStart below), tried once: where every
  // bubble-point start held one liquid in the condensate, else as the very last attempt (the maintainer, 2026-11-18)
  let entrainerTried = false;
  let bubbleFailed = false;   // a bubble-point start that failed for a stage liquid without a bubble point, or left its stages where no column of this feed is (the start for non-condensable gases)
  // the feed's non-condensable gases, looked for only once an attempt has failed (nonCondensable below)
  let gasesFound;
  const feedGases = () => (gasesFound ??= [nonCondensable(th, feedTotal.map(v => v / F))])[0];
  const tryEntrainer = (last = false) => {
    if (entrainerTried || !decanter || opts.homotopy || (last && opts.quick) || cf) return;
    entrainerTried = true;
    const a = { dTmax: 20, maxIt: cap < Infinity ? cap : 50, patient: cap === Infinity };
    let c;
    try { c = entrainerStart(th, inp, fJ, HF); } catch (e) { if (e?.code !== "NO_CONVERGENCE") throw e; c = { why: `it failed: ${e.message}` }; }
    if (!c.u) { tried.push(`the entrainer start was not built: ${c.why} (${took()})`); return; }
    const startName = `entrainer start (the top vapour at the heterogeneous azeotrope ${c.azeotrope.x.map(v => fmt(v)).join(", ")} at ${fmt(c.azeotrope.T_K)} K, a start reflux ratio of ${fmt(c.R)} by the decanter's lever rule)`;
    const r = newton(c.u, a);
    tried.push(`Newton from the ${startName}, steps of at most ${a.dTmax} K (${r.iterations} iterations, ${took()}${r.converged ? "" : `: ${r.why}`})`);
    if (r.converged) result = { ...r, start: startName };
    else if (r.P) { cold = { last: r }; if (r.iterations < LONG_NEWTON) slow.push({ r, startName }); }
  };   // the cold starts' Newton attempts that stopped early, for the last attempts
  if (!result && !th.ions && !(opts.homotopy && startU)) {
    // a decanter fixes no reflux ratio for the start: a few start values are tried in turn (only the start: the
    // reflux is the whole refluxed liquid at the solution)
    // without a condenser: the sum-rates start, its temperatures from the energy balances (wide-boiling absorbers),
    // then with each stage at its liquid's bubble point (narrow-boiling strippers)
    const R0s = decanter ? (opts.startReflux ? [opts.startReflux] : DECANTER_START_REFLUX) : hasCondenser ? [null] : wideBoiling(th, inp, fJ) ? ["energy", "bubble"] : ["bubble", "energy"];
    let ran = 0, oneLiquid = 0;   // the bubble-point starts that Newton ran from, and those refused for one liquid
    bubbleFailed = false;
    for (const R0 of R0s) {
      // a given maxIterations is the budget of each attempt: the attempt runs to it, without the early stop
      // (PATIENCE) that hands a slow attempt on to the next start or to the continuation (EA-12, 2026-11-14)
      const a = { dTmax: 20, maxIt: cap < Infinity ? cap : 50, patient: cap === Infinity };
      // a start whose own bubble points fail (a stage composition with no bubble point in the records' range) is
      // recorded and the next start tried, not the column ended (2026-11-18: water + ethanol + cyclohexane, 40 stages).
      // So is a start that a model refuses as outside its range (OUT_OF_RANGE): a start value is a trial state, not the
      // answer (2026-12-02: PR + MHV1, whose NRTL activity coefficients overflow at a start sweep's 42 K bubble point);
      // the answer's own states are not touched by this, and the strict range mode still refuses at once
      let c;
      try { c = hasCondenser ? bubblePointStart(th, inpStart, fJ, HF, { R0 }) : sumRatesStart(th, inpStart, fJ, HF, { temperatures: R0 }); }
      catch (e) {
        // (in the strict range mode the refusal stands, with a tip: the maintainer, 2026-12-03, decision 2026-12-02-05)
        if (e?.code === "OUT_OF_RANGE" && strictRanges()) throw strictStartTip(e);
        if (e?.code !== "NO_CONVERGENCE" && e?.code !== "OUT_OF_RANGE") throw e;
        if (hasCondenser && e?.code === "NO_CONVERGENCE") bubbleFailed = true;
        tried.push(`the ${hasCondenser ? "bubble-point" : "sum-rates"} start${R0 != null ? ` (${hasCondenser ? "a start reflux ratio of " : "temperatures "}${R0})` : ""} failed: ${e.message} (${took()})`);
        continue;
      }
      cold = { ...c, last: cold?.last };
      if (c.noSplit) { oneLiquid += 1; tried.push(`the bubble-point start with a start reflux ratio of ${R0}: its condensate holds one liquid, so it was not used (${took()})`); continue; }
      ran += 1;
      const r = newton(c.u, a);
      const startName = hasCondenser ? `bubble-point start${R0 != null ? ` (a start reflux ratio of ${R0})` : ""}` : `sum-rates start (temperatures ${R0 === "energy" ? "from the energy balances" : "at the bubble points"})`;
      tried.push(`Newton from the ${startName}, steps of at most ${a.dTmax} K (${r.iterations} iterations, ${took()}${r.converged ? "" : `: ${r.why}`})`);
      if (r.converged) { result = { ...r, start: hasCondenser ? `bubble-point method (Wang-Henke)${R0 != null ? ` with a start reflux ratio of ${R0}` : ""}` : `sum-rates method (Burningham-Otto), temperatures ${R0 === "energy" ? "from the energy balances" : "at the bubble points"}` }; break; }
      if (r.P) { cold.last = r; if (r.iterations < LONG_NEWTON) slow.push({ r, startName }); }
      // a start with stages below their liquid's freezing point (a spurious bubble root; decision 2026-12-11-02):
      // the start for non-condensable gases is tried last, as for a start that failed
      if (hasCondenser && c.frozen?.length) bubbleFailed = true;
      // so is a start colder on every stage than the bubble point of the feed without its gases: the bottoms, heavier
      // than that feed, boil above it, so the sweeps never left the temperature the gases gave them (decision 2026-12-22-03)
      if (hasCondenser && !decanter && !opts.homotopy && !bubbleFailed && c.hottest < feedGases()?.T) bubbleFailed = true;
    }
    // the entrainer start (proposal 0025, step 1; entrainerStart below): a decanter whose bubble-point starts all held
    // one liquid in the condensate (a feed with a little entrainer: the start cannot see it), so that no Newton attempt
    // was made. Only there, so that every column that converged before keeps its path and its answer. Not in a step of
    // the continuation (its K-values are not the column's)
    if (!result && decanter && ran === 0 && oneLiquid > 0) tryEntrainer();
    // the start for non-condensable gases (docs/decisions/2026-12-09-12-column-noncondensables.md and 2026-12-22-03-
    // rigorous-column-more-gas.md): where the feed carries gases, its own bubble point is far below every temperature
    // of the column (164 K for a column at 385 to 418 K), the ordinary start puts every stage there, where nothing
    // separates, and neither Newton nor the continuation, which begins with the same start, leaves it. The same start
    // from the bubble point of the feed without its gases then, only where the ordinary start is known to be bad: a stage
    // liquid without a bubble point, or with one below its freezing point, or every stage too cold (above). Where its Newton stops early, it is resumed with the others below
    if (!result && hasCondenser && !decanter && !opts.homotopy && bubbleFailed) {
      const a = { dTmax: 20, maxIt: cap < Infinity ? cap : 50, patient: cap === Infinity };
      let c = null;
      try { c = bubblePointStart(th, inpStart, fJ, HF, { noncondensable: true }); } catch (e) {
        if (e?.code !== "NO_CONVERGENCE" && e?.code !== "OUT_OF_RANGE") throw e;
        tried.push(`the start for non-condensable gases failed: ${e.message} (${took()})`);
      }
      if (c) {
        const g = feedGases(), many = c.kept.length > 1;
        const where = `${g ? `, from the bubble point of the feed without ${g.gases.map(i => th.names[i]).join(", ")}, ${fmt(g.T)} K` : ""}${c.kept.length ? `, the temperature of stage${many ? "s" : ""} ${c.kept.map(j => j + 1).join(", ")} kept where ${many ? "their liquids" : "its liquid"} had no bubble point` : ""}`;
        const startName = `bubble-point start for non-condensable gases${where}`;
        const r = newton(c.u, a);
        tried.push(`Newton from the ${startName} (${r.iterations} iterations, ${took()}${r.converged ? "" : `: ${r.why}`})`);
        if (r.converged) result = { ...r, start: `bubble-point method (Wang-Henke) for non-condensable gases${where}` };
        else if (r.P) { cold = { ...c, last: r }; if (r.iterations < LONG_NEWTON) slow.push({ r, startName }); }
      }
    }
  }
  // continuation: a column whose components all have the same volatility (ln K_i replaced by its mean over the
  // components) is solved first, and the differences are brought back in steps, each solve started from the last.
  // Long columns with very pure products need it: their equations are nearly singular, and Newton from the bubble-point
  // start does not reach the solution. The mean is the plain mean over the components; as the very last attempt (no
  // maxIterations given), the mean weighted by the stage's liquid, sum_i x_i ln K_i (CONTINUATION_MEANS): with the plain
  // mean a trace component (0.001 mass % of acetic acid in CHEPTA-Lab's column 11, 2026-11-17) weighs as much as the
  // main ones and changes the whole path, whatever its amount. Last, so that every column that converged before
  // converges by the same path
  const continuation = weight => {
    const name = weight === "plain" ? "continuation in the relative volatilities" : "continuation in the relative volatilities, the mean weighted by the liquid";
    let t = 0, dt = 0.25, prev = null, steps = 0;
    while (t < 1 && dt >= 1 / 256 && steps < 60) {
      const tn = Math.min(1, t + (prev ? dt : 0)), steps0 = steps++;
      const toward = f => (x, y, T, j) => {
        const a = f(x, y, T, j), mean = weight === "plain" ? sum(a) / a.length : sum(a.map((v, i) => v * x[i])) / sum(x);
        return a.map(v => tn * v + (1 - tn) * mean);
      };
      const blend = tn === 1 ? th : { ...th, lnK: toward(th.lnK), ...(th.base ? { base: { ...th.base, lnK: toward(th.base.lnK) } } : {}) };
      try {
        const r = solveCascade({ ...opts, thermo: blend, start: prev, homotopy: tn < 1 ? "step" : "last" });
        prev = r; t = tn; dt = Math.min(0.5, dt * 1.5);
        if (tn === 1) return { ...r, solver: { ...r.solver, start: `${name} (${steps0 + 1} steps)`, tried: [...tried, `${name}: solved in ${steps0 + 1} steps, ${took()}`] } };
      } catch (e) {
        if (e?.code !== "NO_CONVERGENCE") throw e;
        if (!prev) break;
        dt /= 2;
      }
    }
    tried.push(`${name} (stopped at ${fmt(t * 100)} % of the way, after ${steps} steps, ${took()})`);
    return null;
  };
  // the condenser's temperature by way of a vapour share (see its call below): the column at the share s0, then the
  // temperature in steps from that column's to the one asked for (a step halved where Newton fails from the last)
  function viaShare() {
    const name = "the condenser's temperature reached from a column at a vapour share";
    let s0;
    try { s0 = startShare(th, inpStart, fJ, HF); } catch (e) {
      if (e?.code !== "NO_CONVERGENCE") throw e;
      tried.push(`${name}: its start failed (${e.message}; ${took()})`); return null;
    }
    const at = cs => ({ ...opts, ends: { ...opts.ends, condenser_spec: cs }, __viaShare: true });
    let base;
    try { base = solveCascade({ ...at({ kind: "vapour_share", value: s0 }), start: null, startEarly: false }); } catch (e) {
      if (!["NO_CONVERGENCE", "PHASE_SPLIT", "OUT_OF_RANGE"].includes(e?.code)) throw e;
      tried.push(`${name}: the column at a vapour share of ${fmt(s0)} (from a flash of the start's top vapour at ${fmt(cspec.value)} K) was not solved either (${e.code}; ${took()})`);
      return null;
    }
    const T0 = base.stages[0].T_K, Tt = cspec.value, way = [];
    let prev = base, t = 0, dt = 1, steps = 0;
    while (steps < VIA_SHARE.maxSteps && dt >= VIA_SHARE.minStep) {
      const tn = Math.min(1, t + dt), Tk = T0 + (Tt - T0) * tn;
      steps += 1;
      try {
        const r = solveCascade({ ...at({ kind: "T_K", value: Tk }), start: prev, startEarly: false, homotopy: tn < 1 ? "step" : "last" });
        prev = r; t = tn; way.push(fmt(Tk)); dt = Math.min(1, 2 * dt);
        if (tn === 1) {
          const note = `${name}: the column at a vapour share of ${fmt(s0)} (from a flash of the start's top vapour at ${fmt(Tt)} K) converged with its condenser at ${fmt(T0)} K (${base.solver?.start ?? "Newton"}); then the condenser's temperature given, ${way.length > 1 ? `in ${way.length} steps (${way.join(", ")} K)` : "in one step"}, each solve started from the last (${took()})`;
          return { ...r, iterations: base.iterations + r.iterations, solver: { ...r.solver, start: `${name} (a vapour share of ${fmt(s0)}, then ${way.length} step${way.length > 1 ? "s" : ""} in the condenser's temperature)`, tried: [...tried, note] } };
        }
      } catch (e) {
        if (!["NO_CONVERGENCE", "PHASE_SPLIT"].includes(e?.code)) throw e;
        if (tn === 1 && e.code === "PHASE_SPLIT") throw e;   // the answer itself would hold two liquids: refused as such
        dt /= 2;
      }
    }
    tried.push(`${name}: the column at a vapour share of ${fmt(s0)} converged with its condenser at ${fmt(T0)} K, but the condenser's temperature was brought only ${fmt(t * 100)} % of the way to ${fmt(Tt)} K${way.length ? ` (reached ${way[way.length - 1]} K)` : ""}, after ${steps} steps (${took()})`);
    return null;
  }
  // (quick: a trial column of the specifications' outer loop: Newton from its neighbour gives up early, then the
  // bubble-point start; no continuation)
  if (!result && !opts.homotopy && !opts.quick) {
    const r = continuation(CONTINUATION_MEANS[0]);
    if (r) return r;
  }
  // the last attempts (no maxIterations given): Newton resumed from where each cold start stopped, in their order, to
  // LONG_NEWTON iterations in all, without the early stop (EA-12, 2026-11-14)
  for (const { r: r0, startName } of slow) {
    if (result || opts.homotopy || opts.quick || cap < Infinity) break;
    const r = newton(r0.u, { dTmax: 20, maxIt: LONG_NEWTON - r0.iterations });
    tried.push(`Newton resumed from where the ${startName} stopped, without the early stop (${r0.iterations + r.iterations} iterations in all, ${took()}${r.converged ? "" : `: ${r.why}`})`);
    if (r.converged) result = { ...r, iterations: r0.iterations + r.iterations, start: `${startName}, Newton resumed without the early stop` };
    else if (r.P) cold.last = r;
  }
  if (!result && !opts.homotopy && !opts.quick && cap === Infinity) {
    const r = continuation(CONTINUATION_MEANS[1]);
    if (r) return r;
  }
  // the vapour + liquid condenser given by its temperature (proposal 0029, step 1; CHEPTA-Lab M6, 2026-11-26): where
  // every attempt above failed, the same column at a vapour share is solved first (the share from a flash of the
  // start's top vapour at the given temperature), and the condenser's temperature is then brought from that column's
  // to the one asked for, each step started from the last (VIA_SHARE). The continuation in the volatilities cannot help
  // here: its first column, without any separation, has no top vapour that is partly condensed at the given
  // temperature. Last, so that every column that converged before keeps its path
  if (!result && vl && cspec.kind === "T_K" && !opts.homotopy && !opts.quick && !opts.epsStep && !opts.__viaShare) {
    const r = viaShare();
    if (r) return r;
  }
  // the very last attempt of a decanter (the maintainer, 2026-11-18, answer 1 of decision 2026-11-18-03): the entrainer
  // start where every other attempt failed, so that no column that converged before changes its path
  if (!result) tryEntrainer(true);
  if (!result) {
    const last = cold?.last;
    const condenserVapour = inp.condenser === "partial" || vl;
    // the vapour distillate the specifications give, mol/s, where they give one
    const topVapour = () => {
      const q = k => inp.specs.find(p => p.kind === k)?.value;
      if (vl) return cspec.kind === "vapour_rate" ? cspec.value : null;
      return q("distillate_rate") ?? (q("bottoms_rate") != null ? inp.Fnet - q("bottoms_rate") : null);
    };
    // the vapour + liquid condenser whose solver ended with a distillate at zero, or a temperature outside the top
    // vapour's two-phase range: refused as outside the range, with that range (proposal 0026)
    if (vl && last?.P && !opts.homotopy) {
      const p = last.P[0], lim = topVapourLimits(th, last.P[1].y);
      const out = cspec.kind === "T_K" ? (lim.dew != null && cspec.value >= lim.dew ? "liquid" : lim.bubble != null && cspec.value <= lim.bubble ? "vapour" : null)
        : !(p.U > 1e-6 * F) ? "liquid" : !(p.V > 1e-6 * F) ? "vapour" : null;
      if (out) throw condenserRange(th, last.P, cspec, out, lim, true);
    }
    const { g } = last ? groups(last.P) : { g: null };
    let hint = cold?.boilupWarning ? ` ${cold.boilupWarning}` : "";
    // (only where the last iterate's vapour share is large: CHEPTA-Lab M6, 2026-11-26, a share of 0.8 % got this hint)
    const lastShare = vl && last?.P ? last.P[0].V / (last.P[0].V + last.P[0].U) : null;
    if (vl && inp.specs.some(q => q.kind === "reflux_ratio") && lastShare > LARGE_SHARE) hint += ` With the vapour + liquid condenser the reflux ratio is the reflux over the liquid distillate (L1 / U1); on the last iterate ${fmt(lastShare * 100)} % of the distillate left as vapour, and a small liquid distillate means a small reflux: give the reflux by another specification (a duty, a boil-up ratio) where most of the distillate leaves as vapour.`;
    else if (vl && cspec.kind === "T_K") hint += ` The condenser is given by its temperature${lastShare != null ? ` (on the last iterate ${fmt(lastShare * 100)} % of the distillate left as vapour)` : ""}: the same column given by its vapour share (vapour_share) or its vapour distillate's flow (vapour_distillate_kmol_h) may converge and show the condenser's temperature it reaches.`;
    // (a feed with non-condensable gases: they leave with the vapour distillate, so its flow has a lower bound; near it,
    // and with little boil-up, they leave with the bottoms instead; decision 2026-12-22-03)
    const ng = hasCondenser && !decanter && !opts.homotopy && !opts.quick ? feedGases() : null;
    if (ng && condenserVapour) {
      const kmolh = v => `${fmt(v * 3.6)} kmol/h`, G = sum(ng.gases.map(i => feedTotal[i])), D = topVapour();
      const names = ng.gases.map(i => th.names[i]).join(", ");
      if (D != null && !(D > G)) hint += ` The feed carries ${kmolh(G)} of non-condensable gases (${names}: above their critical temperatures where the rest of the feed boils, ${fmt(ng.T)} K), more than the vapour distillate asked for, ${kmolh(D)}: the rest of the gases would have to stay dissolved in the liquid products. Take a vapour distillate above ${kmolh(G)}, or give the condenser's temperature (condenser_T_K) in place of the flow, and the flow follows.`;
      else hint += ` The feed carries ${kmolh(G)} of non-condensable gases (${names}). With a small reflux or boil-up they are no longer stripped out and begin to leave with the bottoms: take a larger reflux ratio or boil-up, or, if gas in the bottoms is wanted, give its flow there (specifications: component_flow, product "bottoms") together with the condenser's temperature or the distillate flow.`;
    }
    if (anyDraw) hint += ` The column has ${inp.draws.length > 1 ? "side draws" : "a side draw"} (${inp.draws.map(d => `${fmt(d.rate)} mol/s of ${d.phase} from stage ${d.stage + 1}`).join(", ")}): a draw larger than the liquid or the vapour that reaches its stage has no solution; take a smaller draw, or a larger reflux (for a liquid draw) or boil-up (for a vapour draw).`;
    if (last && th.stable && phases !== "VLL") {
      const split = last.P.map((p, j) => j).filter(j => { try { return !th.stable(last.P[j].x, last.P[j].T).stable; } catch { return false; } });
      if (split.length) hint += ` On the last iterate the liquid of stage${split.length > 1 ? "s" : ""} ${split.map(j => j + 1).join(", ")} would split into two liquids: the column may hold two liquids there, which phases "VL" (one liquid) does not represent; turn on "look for two liquids on the stages" (phases "VLL", activity models).`;
    } else if (last && phases === "VLL" && th.split) {
      // two liquids are already allowed (EA-8, 2026-11-14: the advice to turn them on was given although they were on)
      const two = last.P.map((p, j) => j).filter(j => { try { const q = th.split(last.P[j].x, last.P[j].T); return q && q.beta > 0; } catch { return false; } });
      if (two.length) hint += ` Two liquids are allowed on the stages (phases "VLL"); on the last iterate stage${two.length > 1 ? "s" : ""} ${two.map(j => j + 1).join(", ")} held two liquids. Newton converges slowly where a stage's liquid sits at the edge of the two-liquid region.`;
    }
    throw fail("NO_CONVERGENCE", `Column: the rigorous column did not converge. Tried: ${tried.join("; ")}.${g ? ` Last residuals: material ${fmt(g.material)} mol/s, equilibrium ${fmt(g.equilibrium)}, energy ${fmt(g.energy)} W, specifications ${fmt(g.specifications)}.` : ""}${hint} This does not show that the column has no solution: ${cap < Infinity ? "raise the iteration limit, or " : ""}${hasCondenser ? "try other specifications (a larger reflux, another product flow), more stages, or another feed stage" : hasReboiler ? "try another specification (another boil-up or bottoms flow), more stages, or other feed stages" : "try other feeds (more liquid or less gas), more stages, other feed stages, or stage duties that remove the heat of absorption"}.`,
      { tried, residuals: g, tolerances: { ...limits, units: { material: "mol/s", energy: "W", equilibrium: "mole fraction", summation: "mole fraction", specifications: "relative" } } });
  }

  // ---- the full second-liquid test at the answer (proposal 0028, item 2): during Newton a stage's clearly stable
  // verdict may be reused at points next to its last full test (two-liquids.js, TM_MARGIN); at the answer every stage is
  // tested again in full, the reuse off. Where a verdict changes, Newton goes on from there with the reuse off
  if (th.setReuse && !th.smooth && th.reuses() && opts.homotopy !== "step" && opts.epsStep !== "intermediate") {
    th.setReuse(false);
    try {
      let P1 = allProps(result.u);
      P1.res = residualOf(P1);
      if (meets(groups(P1).g)) result = { ...result, P: P1 };
      else {
        const r = newton(result.u, { dTmax: 20, maxIt: 40, patient: true });
        tried.push(`the full second-liquid test at the answer changed a stage's liquids; Newton went on with the test at every point (${r.iterations} iterations, ${took()}${r.converged ? "" : `: ${r.why}`})`);
        if (!r.converged) throw fail("NO_CONVERGENCE", `Column: the rigorous column did not converge: at the answer the full second-liquid test changed a stage's liquids, and Newton did not converge from there. Tried: ${tried.join("; ")}.`, { tried });
        result = { ...result, ...r, iterations: result.iterations + r.iterations };
      }
    } finally { th.setReuse(true); }
  }

  // ---- the solution
  const P = result.P;
  const { g, stageRes } = th.ions ? { g: ionResiduals, stageRes: P.map(() => null) } : groups(P);
  // the checks of the solution below are those of the column's answer: not of a step of a continuation
  const checked = opts.homotopy !== "step" && opts.epsStep !== "intermediate";
  const Qc = hasCondenser ? energyIn(0, null, P[0], P[1], P) : 0;              // heat removed by the condenser, W
  const Qr = hasReboiler ? -energyIn(N - 1, P[N - 2], P[N - 1], null, P) : 0;   // heat added by the reboiler, W
  let decanterLiquids = null;
  if (decanter && checked) {
    const p = P[0], gap = Math.max(...p.x.map((v, i) => Math.abs(v - p.xd[i])));
    if (gap < 1e-6) {
      throw fail("NO_CONVERGENCE", `Column: the decanter's two liquids came out the same (${th.names.map((nm, i) => `${nm} ${fmt(p.x[i])}`).join(", ")}): the condensate holds one liquid here, so the decanter has nothing to separate. Use a total condenser, or other specifications (a condensate inside the two-liquid region).`);
    }
    const rr = th.density(p.x, p.T), rd = th.density(p.xd, p.T);
    const refluxIs = rr != null && rd != null ? (rr <= rd ? "light" : "heavy") : inp.refluxLiquid;
    if (refluxIs !== inp.refluxLiquid) {
      throw fail("NO_CONVERGENCE", `Column: the solver reached the decanter's other branch: the refluxed liquid (${fmt(rr)} kg/m3) is the ${refluxIs} one, not the ${inp.refluxLiquid} one asked for. Try other specifications.`);
    }
    const one = (x, flow, rho) => ({ x, flow, rho });
    decanterLiquids = { [inp.refluxLiquid]: one(p.x, p.L, rr), [inp.refluxLiquid === "light" ? "heavy" : "light"]: one(p.xd, p.V, rd), named: rr != null && rd != null ? "density" : "as asked", reflux: inp.refluxLiquid };
  }
  // the smooth stage's check (proposal 0024, (c)): a stage on the one-liquid side of its complementarity (beta <= s)
  // must pass the tangent-plane test; one on the two-liquid side has w and x' apart (smoothNewton refuses the trivial
  // solution). A stage that fails is reported, never returned
  let twoLiquidCheck = null;
  if (th.smooth && checked) {
    const bad = [];
    let two = 0, one = 0;
    for (let j = 0; j < N; j++) {
      if (j === 0 && total) continue;
      const s = th.split(P[j].x, P[j].T, j);
      if (s && s.beta > s.s) { two++; continue; }
      one++;
      const st = th.base.stable ? th.base.stable(P[j].x, P[j].T) : { stable: true };
      if (!st.stable) bad.push(j + 1);
    }
    if (bad.length) {
      throw fail("NO_CONVERGENCE", `Column: the smooth two-liquid stage converged to one liquid on stage${bad.length > 1 ? "s" : ""} ${bad.join(", ")}, whose liquid is not stable as one liquid (tangent-plane test): this answer is not returned.`, { stages: bad });
    }
    twoLiquidCheck = { stages_two_liquids: two, stages_one_liquid: one, passed: true };
  }
  // the vapour + liquid condenser (proposal 0026): both distillates present, and one liquid in the condenser
  if (vl && checked) {
    const p = P[0];
    if (!(p.U > ZERO_PRODUCT * F && p.V > ZERO_PRODUCT * F)) throw condenserRange(th, P, cspec, p.U <= ZERO_PRODUCT * F ? "liquid" : "vapour");
    const st = th.twoLiquids ? (th.base.stable ? th.base.stable(p.x, p.T) : { stable: true }) : th.stable ? th.stable(p.x, p.T) : { stable: true };
    if (st && !st.stable) {
      throw fail("PHASE_SPLIT", `Column: the condensate of the vapour + liquid condenser would split into two liquids (at ${fmt(p.T)} K: its liquid ${th.names.map((nm, i) => `${nm} ${fmt(p.x[i])}`).join(", ")}${st.trial ? ` splits off a liquid ${th.names.map((nm, i) => `${nm} ${fmt(st.trial[i])}`).join(", ")}` : ""}). This condenser holds a vapour and one liquid, as in the open simulators (proposal 0026; no vented decanter is built): use a decanter ("decanter" condenser) if no vapour leaves, or this condenser followed by a decanter (the flash drum with two liquids) if one does.`,
        { stages: [{ stage: 1, T_K: p.T, x: p.x, trial: st.trial }] });
    }
  }
  // the phase-stability check: a second liquid on a stage is refused, never returned as a metastable answer
  if (th.twoLiquids && checked) {
    // two liquids are represented; a third is not (as by the flash)
    const third = [];
    for (let j = 0; j < N; j++) {
      if (j === 0 && decanter && th.smooth) continue;   // the reflux: one liquid of the decanter (its own check above)
      if (j === 0 && vl) continue;                        // the vapour + liquid condenser: one liquid, checked above
      const s = th.third(P[j].x, P[j].T, j);
      if (s) third.push({ stage: j + 1, T_K: P[j].T, x: s.x, trial: s.trial });
    }
    if (third.length) {
      const w = third[0];
      throw fail("PHASE_SPLIT", `Column: a third liquid would form on stage${third.length > 1 ? "s" : ""} ${third.map(s => s.stage).join(", ")} (stage ${w.stage} at ${fmt(w.T_K)} K: its liquid ${th.names.map((nm, i) => `${nm} ${fmt(w.x[i])}`).join(", ")} splits again). The column holds a vapour and at most two liquids on each stage, as the flash drum does, so it does not return this answer.`,
        { stages: third });
    }
  } else if (th.stable && checked) {
    const split = [];
    for (let j = vl ? 1 : 0; j < N; j++) {
      const s = th.stable(P[j].x, P[j].T);
      if (s && !s.stable) split.push({ stage: j + 1, T_K: P[j].T, x: P[j].x, trial: s.trial });
    }
    if (split.length) {
      const w = split[0];
      throw fail("PHASE_SPLIT", `Column: a second liquid would form on stage${split.length > 1 ? "s" : ""} ${split.map(s => s.stage).join(", ")} (stage ${w.stage} at ${fmt(w.T_K)} K: its liquid ${th.names.map((nm, i) => `${nm} ${fmt(w.x[i])}`).join(", ")} splits off a liquid ${w.trial ? th.names.map((nm, i) => `${nm} ${fmt(w.trial[i])}`).join(", ") : ""}). With phases "VL" the column holds one liquid on each stage, so it does not return this answer. Turn on "look for two liquids on the stages" (phases "VLL", activity models only), or change the feed or the specifications, or separate the liquids first (a decanter: the flash drum).`,
        { stages: split });
    }
  }
  // the pumparounds (proposal 0029, step 6): each returned liquid's temperature and duty; a return that would not be
  // all liquid (above its bubble point) is refused, never returned
  const pumparoundsOut = PA.map((q, k) => {
    const s = P[q.from], ret = paReturn(q, P), h = ret.H / ret.R;
    const Tb = th.bubbleT(s.x);
    let Tret = q.return_T_K;
    if (Tret == null) {
      // the temperature at which the liquid has the returned enthalpy (bisection in T; the liquid below its bubble point)
      if (!(h <= th.hL(s.x, Tb, q.from) + 1e-9 * Math.abs(h))) Tret = Infinity;
      else {
        let lo = th.ions ? 273.15 : Math.max(20, Tb - 400), hi = Tb;
        if (checked && th.ions && h < th.hL(s.x, lo, q.from)) throw fail("OUT_OF_RANGE", `Column: pumparound ${k + 1} (from stage ${q.from + 1} to stage ${q.to + 1}) would return its liquid below 0 °C, where the ion model ends. Remove less heat, or pump more liquid around.`, { pumparound: k + 1 });
        for (let it = 0; it < 100 && hi - lo > 1e-9; it++) { const mid = (lo + hi) / 2; if (th.hL(s.x, mid, q.from) > h) hi = mid; else lo = mid; }
        Tret = (lo + hi) / 2;
      }
    }
    if (checked && !(Tret <= Tb + 1e-9)) throw fail("OUT_OF_RANGE", `Column: pumparound ${k + 1} (from stage ${q.from + 1} to stage ${q.to + 1}) would return its liquid ${Number.isFinite(Tret) ? `at ${fmt(Tret)} K, above its bubble point, ${fmt(Tb)} K` : "with more heat than a liquid at its bubble point holds"}: part of it would boil, which a pumparound of liquid does not represent. Remove more heat (a more negative duty) or give a lower return temperature.`, { pumparound: k + 1, bubble_K: Tb });
    return { from: q.from + 1, to: q.to + 1, rate: ret.R, T_from_K: s.T, return_T_K: Tret, duty_W: ret.H - ret.R * s.hL, flows: s.x.map(a => a * ret.R) };
  });
  const warnings = [];
  const Vmax = Math.max(...P.map((p, j) => (j === 0 && total ? 0 : p.V)));
  // the equilibrium stages between the condenser and the reboiler (every stage of an absorber or a stripper)
  const dryL = P.map((p, j) => j).filter(j => endOf(j) === null && P[j].L < DRY_FRACTION * Vmax).map(j => j + 1);
  const dryV = P.map((p, j) => j).filter(j => (j > 0 || !hasCondenser) && P[j].V < Vmax / TURNDOWN).map(j => j + 1);
  // with nonvolatile components a stage dries out when its liquid is almost only them: the liquid that can still boil
  // (the volatile components) falls below the same fraction of the column's largest vapour flow; the reboiler counts
  const dryNV = nonvol ? P.map((p, j) => j).filter(j => !(j === 0 && hasCondenser) && !dryL.includes(j + 1)
    && sum(P[j].l.filter((_, i) => !nonvol[i])) < DRY_FRACTION * Vmax).map(j => j + 1) : [];
  if (dryL.length) {
    warnings.push({ code: "DRY_STAGE", stage: dryL[0], stages: dryL, message: `Stage${dryL.length > 1 ? "s" : ""} ${dryL.join(", ")} run${dryL.length > 1 ? "" : "s"} dry: the liquid leaving ${dryL.length > 1 ? "them is" : "it is"} ${fmt(Math.min(...dryL.map(k => P[k - 1].L)) / Vmax * 100)} % of the column's largest vapour flow (below ${DRY_FRACTION * 100} %). The usual cause: too low a reflux, or a feed that is all vapour.`,
      remedy: "Raise the reflux ratio (or the condenser duty), or feed the column with more liquid." });
  }
  if (dryNV.length) {
    const nvNames = th.names.filter((_, i) => nonvol[i]).join(", ");
    const vol = k => sum(P[k - 1].l.filter((_, i) => !nonvol[i]));
    warnings.push({ code: "DRY_STAGE", stage: dryNV[0], stages: dryNV, phase: "volatile liquid", message: `Stage${dryNV.length > 1 ? "s" : ""} ${dryNV.join(", ")} ${dryNV.length > 1 ? "are" : "is"} nearly boiled dry: ${dryNV.length > 1 ? "their" : "its"} liquid is ${fmt(Math.min(...dryNV.map(k => sum(P[k - 1].l.filter((_, i) => nonvol[i])) / P[k - 1].L)) * 100)} % or more nonvolatile (${nvNames}), and its volatile part is ${fmt(Math.min(...dryNV.map(vol)) / Vmax * 100)} % of the column's largest vapour flow (below ${DRY_FRACTION * 100} %). The nonvolatile liquid stays, but there is hardly any solvent left to boil; it may crystallize or become too viscous, which the column does not represent.`,
      remedy: "Boil off less (a smaller boil-up or reboiler duty, a larger bottoms flow), or feed more solvent." });
  }
  if (dryV.length) {
    warnings.push({ code: "DRY_STAGE", stage: dryV[0], stages: dryV, phase: "vapour", message: `Stage${dryV.length > 1 ? "s" : ""} ${dryV.join(", ")} carr${dryV.length > 1 ? "y" : "ies"} little vapour: ${fmt(Math.min(...dryV.map(k => P[k - 1].V)) / Vmax * 100)} % of the column's largest vapour flow, below 1/${TURNDOWN}, the turndown of bubble-cap trays (sieve trays 1/2, valve trays 1/4; Fermeglia 2021, slide 54). With one diameter for the whole column, ${dryV.length > 1 ? "these trays" : "this tray"} would weep. The usual cause: too low a boil-up, or a cold feed.`,
      remedy: "Raise the boil-up (the reboiler duty), preheat the feed, or give this section a smaller diameter; the column's sizing option checks every tray against flooding and weeping." });
  }
  // the method's notes on every stage; one that names the stage's temperature ("300.00 K is outside that range") is
  // given once, with the span of the stages' temperatures
  const notes = [], span = new Map();
  for (const p of P) {
    for (const w of th.warnings ? th.warnings(p.T) : []) {
      const m = typeof w === "string" ? /^(.*?)([-\d.]+) K is outside that range\.?$/.exec(w) : null;
      if (!m) { if (!notes.includes(w)) notes.push(w); continue; }
      const q = span.get(m[1]) ?? { lo: Infinity, hi: -Infinity, at: notes.push(null) - 1 };
      q.lo = Math.min(q.lo, p.T); q.hi = Math.max(q.hi, p.T); span.set(m[1], q);
    }
  }
  for (const [head, q] of span) notes[q.at] = `${head}${q.hi - q.lo < 0.005 ? `${q.lo.toFixed(2)} K is` : `the stages' ${q.lo.toFixed(2)}-${q.hi.toFixed(2)} K are`} outside that range.`;
  const stages = P.map((p, j) => ({
    stage: j + 1, name: j === 0 && hasCondenser ? "condenser" : j === N - 1 && hasReboiler ? "reboiler" : j === 0 ? "top" : j === N - 1 ? "bottom" : feeds.some(f => f.stage === j) ? "feed" : "stage",
    T_K: p.T, P_kPa: th.P_kPa, L_mol_s: p.L, V_mol_s: j === 0 && total ? 0 : p.V, x: p.x, y: j === 0 && total ? null : p.y,
    K: j === 0 && total ? null : p.K, duty_W: endOf(j) === 0 ? -Qc : endOf(j) === 1 ? Qr : QJ[j], l: p.l, v: p.v, residuals: stageRes[j], ...(p.aqueous ? { aqueous: p.aqueous } : {}),
    ...(p.U ? { U_mol_s: p.U } : {}), ...(p.W ? { W_mol_s: p.W } : {}),
    ...(j === 0 && subcool ? { subcooled_T_K: p.T - subcool, subcooling_K: subcool } : {}),
    ...(th.liquids ? { liquids: j === 0 && decanter ? decanterLiquids : th.liquids(p.x, p.T, p.L, j) } : {}),
    ...(j === 0 && decanter ? { x_distillate: p.xd } : {}),
  }));
  /**
   * How the solution answers to a specification's value or to a side draw's rate (for the outer loop of
   * specifications.js): du/d(theta), u the variables (l, v, T of every stage), from the converged Jacobian by the
   * implicit function theorem, J du/d(theta) = -dr/d(theta). params: { spec: kind } or { draw: index }; null where the
   * column has no such specification.
   */
  const sensitivities = params => {
    P.res = residualOf(P);
    const J = jacobian(result.u, P), r0 = P.res;
    return params.map(prm => {
      let undo, h;
      if (prm.spec) {
        const sp = slot.find(q => q && q.kind === prm.spec);
        if (!sp || sp.kind.endsWith("_duty")) return null;
        const old = sp.value; h = 1e-6 * Math.max(Math.abs(old), 1e-9 * F); sp.value = old + h; undo = () => { sp.value = old; };
      } else {
        const d = inp.draws[prm.draw], arr = d?.phase === "liquid" ? UJ : WJ;
        if (!d) return null;
        const old = arr[d.stage], oldF = Ftot; h = 1e-6 * Math.max(d.rate, 1e-9 * F); arr[d.stage] = old + h; Ftot = oldF - h; undo = () => { arr[d.stage] = old; Ftot = oldF; };
      }
      let r1;
      try { r1 = residualOf(P); } finally { undo(); }
      return bandSolve({ ...J, a: Float64Array.from(J.a) }, r1.map((v, k) => -(v - r0[k]) / h));
    });
  };
  return {
    converged: true, iterations: result.iterations, stages, ...(opts.sensitivity && !th.ions ? { sensitivities } : {}),
    residuals: g, tolerances: { ...limits, units: { material: "mol/s", energy: "W", equilibrium: "mole fraction", summation: "mole fraction", specifications: "relative" } },
    warnings, notes, phases,
    products: { distillate: vl
      // the vapour + liquid condenser: the liquid distillate (port "distillate") and the vapour distillate
      ? { flows: P[0].l.map(a => a * P[0].r), T_K: P[0].T, phase: "liquid", H_W: P[0].U * P[0].hL }
      : { flows: P[0].v.slice(), T_K: P[0].T - subcool, phase: total ? "liquid" : "vapour", H_W: P[0].V * (decanter ? P[0].hD : total ? P[0].hL : P[0].hV) },
      ...(vl ? { vapour_distillate: { flows: P[0].v.slice(), T_K: P[0].T, phase: "vapour", H_W: P[0].V * P[0].hV } } : {}),
      bottoms: { flows: P[N - 1].l.slice(), T_K: P[N - 1].T, phase: "liquid", H_W: P[N - 1].L * P[N - 1].hL },
      // the side draws, in the order given: the stage's liquid or vapour, at its temperature
      draws: inp.draws.map(d => { const p = P[d.stage], liq = d.phase === "liquid", rate = drawRate(d, p);
        return { stage: d.stage + 1, phase: d.phase, rate, ...(d.share != null ? { share: d.share } : {}), ...(d.free ? { found: true } : {}), flows: (liq ? p.x : p.y).map(a => a * rate), T_K: p.T, H_W: rate * (liq ? p.hL : p.hV) }; }) },
    duties: { condenser_W: Qc, reboiler_W: Qr },
    ...(PA.length ? { pumparounds: pumparoundsOut } : {}),
    solver: { method: th.ions ? "Newton on all MESH equations, ions in every stage's liquid" : "Naphtali-Sandholm (Newton on all MESH equations)", start: result.start, tried, ...(twoLiquidCheck ? { two_liquid_check: twoLiquidCheck } : {}) },
  };
}

const tooCold = (th, dT) => { try { return th.bubbleT(th.ions.liquid.ids.map(id => (id === "water" ? 1 : 0))) - dT < 273.15; } catch { return false; } };
/** A column with ions that did not converge: what was tried, where it stood, and what to change. */
function ionsNotConverged({ tried, last }, th, inp) {
  const C = T => `${(T - 273.15).toFixed(0)} °C`, has = f => { for (const S of last) { const s = S.find(f); if (s) return s; } return null; };
  const dry = has(s => s.V < 5e-3 * inp.F && !(s.j === 0 && inp.hasCondenser)), cold = has(s => s.T < 274), hot = has(s => s.T > 470), strong = has(s => s.liquid.solution?.ionicStrength > 30);
  // an absorber or stripper fed upside down: the gas on top, the liquid below
  const gas = inp.feeds.filter(q => q.q < 0.5), wet = inp.feeds.filter(q => q.q >= 0.5), upside = !inp.hasCondenser && !inp.hasReboiler && gas.length && wet.length && Math.max(...gas.map(q => q.stage)) < Math.min(...wet.map(q => q.stage));
  const boils = () => { try { const f = inp.feeds.find(q => !(q.q < 0.5)); return ` (this feed boils at ${C(th.bubbleT(f.flows.map(v => v / sum(f.flows))))}, and it comes in at ${C(f.T_K)})`; } catch { return ""; } };
  const [why, remedy] = upside ? [`The gas enters on stage ${gas[0].stage + 1}, above the liquid on stage ${wet[0].stage + 1}, so the two do not meet`, "exchange the two feed stages: the liquid at the top, the gas at the bottom"] : inp.subcool && (has(s => s.j === 0 && s.T - inp.subcool < 273.15) || tooCold(th, inp.subcool)) ? ["The condenser would cool its liquid below 0 °C, where the ion model ends", "give less subcooling"] : dry && inp.hasReboiler && !inp.hasCondenser ? ["The vapour from the reboiler condenses in the colder feed before it reaches the top, so no gas leaves there", `preheat the feed${boils()}, or raise the boil-up or the duty of the reboiler`]
    : dry && inp.hasReboiler ? ["These specifications leave next to nothing for the reboiler to do: the feed brings in as much vapour as the top takes", "raise the reflux ratio or the distillate flow, or feed the column colder"]
      : dry ? ["The liquid takes up nearly all of the gas, so no gas leaves the top", "use more gas or less liquid, or a mixer: where no gas is left, no column is needed"]
        : cold ? [`Stage ${cold.j + 1} went down to 0 °C, where the ion model ends`, "use warmer feeds, or heat on that stage"]
          : hot ? [`Stage ${hot.j + 1} went up to 200 °C, where the ion model ends`, "use colder feeds, more liquid, or a cooler on that stage"]
            : /iterations were not enough/.test(tried[0]) && tried.length === 1 ? ["The largest number of iterations was reached", "leave max_iterations out, or give 40 or more"]
            : strong ? [`Stage ${strong.j + 1} became far too strong for the ion model (${fmt(strong.liquid.solution.ionicStrength)} mol/kg of ions)`, "use more water, or boil off less"]
              : ["No cause was found", inp.hasReboiler ? "try another boil-up, reflux or product flow, fewer stages, or another feed stage" : "try more liquid or less gas, fewer stages, or another feed stage"];
  return fail("NO_CONVERGENCE", `Column: the column with ions did not converge. ${why}. What to do: ${remedy}. Tried: ${tried.join("; ")}.`, { tried, cause: why });
}

/**
 * Pumparounds, cold (proposal 0029, step 6): The ChemSep Book's advice for columns with large pumparound flows, "to
 * repetitively solve the problem using the old results as the initialization and increasing the pumparound flow"
 * (H. A. Kooijman and R. Taylor, 2nd ed., 2006, public domain, pp. 215-216). The column without its pumparounds first
 * (every attempt of the solver), then their rates (and duties) brought up in steps PA_STEPS, each solve Newton from the
 * last; a step that fails is halved. With a start given (a flowsheet's next pass), Newton from it first.
 */
const PA_STEPS = Object.freeze({ first: 0.25, minStep: 1 / 64, maxSolves: 30 });
function solvePumparounds(opts, th) {
  const tried = [], clock = () => Date.now();
  let t0 = clock();
  const took = () => { const t = clock(), d = t - t0; t0 = t; return `${d} ms`; };
  if (opts.start) {
    try {
      const r = solveCascade({ ...opts, __direct: true });
      return { ...r, solver: { ...r.solver, pumparounds: `from the start given, with the pumparounds (${r.iterations} iterations)` } };
    } catch (e) {
      if (e?.code !== "NO_CONVERGENCE") throw e;
      tried.push(`Newton from the start given, with the pumparounds: not converged (${took()})`);
    }
  }
  const { pumparounds: _p, ...without } = opts;
  let prev;
  try { prev = solveCascade({ ...without, start: opts.start ?? null }); } catch (e) {
    if (e?.code === "NO_CONVERGENCE") e.message += " (This was the column without its pumparounds, the first step of the column with them: The ChemSep Book's advice to bring the pumparound flow up from a solved column.)";
    throw e;
  }
  tried.push(`the column without its pumparounds: converged (${prev.solver?.start ?? "Newton"}, ${took()})`);
  let t = 0, dt = PA_STEPS.first, solves = 0;
  const way = [];
  while (t < 1 && dt >= PA_STEPS.minStep && solves < PA_STEPS.maxSolves) {
    const tn = Math.min(1, t + dt);
    solves += 1;
    try {
      // (a step short of the flows given is a step of a continuation: the answer's checks are those of the last)
      const r = solveCascade({ ...opts, start: prev, startEarly: false, __direct: true, __paScale: tn, ...(tn < 1 ? { homotopy: "step" } : {}) });
      prev = r; t = tn; way.push(fmt(tn * 100)); dt = Math.min(1, 2 * dt);
    } catch (e) {
      if (!["NO_CONVERGENCE", "OUT_OF_RANGE"].includes(e?.code) || tn === 1 && e.code === "OUT_OF_RANGE") throw e;
      dt /= 2;
    }
  }
  if (t < 1) throw fail("NO_CONVERGENCE", `Column: the column with its pumparounds did not converge. Tried: ${tried.join("; ")}; the pumparounds' flows brought up in steps reached ${fmt(t * 100)} % of the flows given${way.length ? ` (${way.join(", ")} %)` : ""} after ${solves} solves (${took()}). This does not show that the column has no solution: try smaller pumparound flows, a return nearer the draw, or other specifications.`, { tried });
  tried.push(`the pumparounds' flows brought up in ${way.length} step${way.length > 1 ? "s" : ""} (${way.join(", ")} %), each solve from the last (${took()})`);
  return { ...prev, solver: { ...prev.solver, start: `the column without its pumparounds, then their flows in ${way.length} steps (The ChemSep Book, pp. 215-216)`, tried: [...tried, ...(prev.solver?.tried ?? [])] } };
}

/**
 * Side draws given as a share of their stage's liquid or vapour, cold (proposal 0029, step 4): the same column with
 * those draws at a fixed rate first (each rate s / (1 - s) times the stage's flow, from the last solved column, a few
 * times: SHARE_PASSES), then the share among the MESH equations from that profile. With a start given, Newton from it
 * first.
 */
const SHARE_PASSES = 3;
function solveShares(opts, th) {
  const tried = [];
  opts.draws.forEach((d, k) => {
    if (d?.share != null && !(Number(d.share) > 0 && Number(d.share) < 1)) throw fail("BAD_INPUT", `Column: side draw ${k + 1}: its share is the part of the stage's ${d.phase ?? "liquid"} that is drawn, between 0 and 1, both excluded (got ${JSON.stringify(d.share)}).`);
    if (d?.share != null && d.rate != null) throw fail("BAD_INPUT", `Column: side draw ${k + 1}: give its rate or its share of the stage's ${d.phase ?? "liquid"}, not both.`);
  });
  if (opts.start) {
    try { return solveCascade({ ...opts, __direct: true }); } catch (e) {
      if (e?.code !== "NO_CONVERGENCE") throw e;
      tried.push("Newton from the start given, with the draws by share: not converged");
    }
  }
  const F = sum(opts.feeds.map(f => sum(f.flows)));
  const fixed = rates => opts.draws.map((d, k) => (d?.share != null ? { stage: d.stage, phase: d.phase, rate: rates[k] } : d));
  let rates = opts.draws.map(d => (d?.share != null ? Math.min(d.share / (1 - d.share), 1) * 0.25 * F : null));
  let prev = null;
  for (let pass = 0; pass <= SHARE_PASSES; pass++) {
    let r;
    try { r = solveCascade({ ...opts, draws: fixed(rates), start: prev ?? opts.start ?? null }); } catch (e) {
      if (e?.code !== "NO_CONVERGENCE" || prev || pass > 2) throw e;
      rates = rates.map(v => (v == null ? null : v / 4));   // a first guess too large for the stage: a smaller draw
      continue;
    }
    prev = r;
    rates = opts.draws.map((d, k) => (d?.share != null ? d.share / (1 - d.share) * (d.phase === "vapour" ? r.stages[d.stage - 1].V_mol_s : r.stages[d.stage - 1].L_mol_s) : null));
    tried.push(`pass ${pass + 1}: the draws by share at fixed rates (${opts.draws.map((d, k) => (d?.share != null ? fmt(sum(r.products.draws[k].flows)) : null)).filter(v => v != null).join(", ")} mol/s)`);
  }
  if (!prev) throw fail("NO_CONVERGENCE", "Column: the column with its draws at a fixed rate, the start of the draws by share, did not converge.");
  const r = solveCascade({ ...opts, start: prev, startEarly: false, __direct: true });
  return { ...r, solver: { ...r.solver, start: `the draws by share at fixed rates first (${tried.length} passes), then the shares among the MESH equations from that profile`, tried: [...tried, ...(r.solver?.tried ?? [])] } };
}

/** The vapour + liquid condenser (proposal 0026): a converged column whose liquid or vapour distillate is below this
 *  share of the feed is refused (the limits of the vapour share; a product at zero is never returned). */
const ZERO_PRODUCT = 1e-9;

/**
 * The bubble and dew temperatures of the vapour y at the column's pressure, from the adapter's own K-values (the dew
 * point: sum_i y_i / K_i(x, y, T) = 1 with x = y / K, by bisection in T). Null where there is none in reach (a vapour
 * of light gases has no bubble point at a low pressure). Only for the message of a refusal.
 */
function topVapourLimits(th, y) {
  let bubble = null, dew = null;
  try { const t = th.bubbleT(y); if (Number.isFinite(t)) bubble = t; } catch { /* none */ }
  const f = T => {
    let x = y.slice(), K = null;
    for (let k = 0; k < 30; k++) {
      K = th.lnK(x, y, T).map(Math.exp);
      const w = y.map((v, i) => v / K[i]), s0 = sum(w);
      x = w.map(v => v / s0);
    }
    return Math.log(sum(y.map((v, i) => v / K[i])));
  };
  try {
    let lo = bubble ?? 300, flo = f(lo), hi = lo, fhi = flo;
    // sum y / K falls as T rises: find T with f(T) < 0 above, f > 0 below
    for (let k = 0; k < 80 && !(flo > 0); k++) { lo /= 1.05; flo = f(lo); }
    for (let k = 0; k < 80 && !(fhi < 0); k++) { hi *= 1.05; fhi = f(hi); }
    if (flo > 0 && fhi < 0) {
      for (let k = 0; k < 100 && hi - lo > 1e-6; k++) { const mid = (lo + hi) / 2, fm = f(mid); if (fm > 0) lo = mid; else hi = mid; }
      dew = (lo + hi) / 2;
    }
  } catch { /* none */ }
  return { bubble, dew };
}

/** The refusal of a vapour + liquid condenser with no liquid or no vapour distillate (proposal 0026). */
function condenserRange(th, P, cspec, missing, lim = null, lastIterate = false) {
  lim = lim ?? topVapourLimits(th, P[1].y);
  const range = lim.bubble != null && lim.dew != null ? `between its bubble point, ${fmt(lim.bubble)} K, and its dew point, ${fmt(lim.dew)} K`
    : lim.dew != null ? `below its dew point, ${fmt(lim.dew)} K (it has no bubble point at this pressure: light gases that do not condense)`
      : lim.bubble != null ? `above its bubble point, ${fmt(lim.bubble)} K` : "inside its two-phase range (its bubble and dew points were not found)";
  const asked = cspec.kind === "T_K" ? `a condenser temperature of ${fmt(cspec.value)} K` : cspec.kind === "vapour_rate" ? `a vapour distillate of ${fmt(cspec.value)} mol/s` : `a vapour share of ${fmt(cspec.value)}`;
  return fail("OUT_OF_RANGE", `Column: with ${asked} the vapour + liquid condenser has no ${missing} distillate${lastIterate ? " (on the solver's last iterate)" : ""}: the top vapour (${th.names.map((nm, i) => `${nm} ${fmt(P[1].y[i])}`).join(", ")}) splits into a vapour and a liquid only at a condenser temperature ${range}, at the column's pressure. For no vapour use a total condenser, for no liquid distillate a partial one.`,
    { missing, bubble_K: lim.bubble, dew_K: lim.dew, condenser_spec: cspec });
}

/** A column start refused in the strict range mode: the same refusal, with the tip that the default mode goes on. */
const STRICT_START_TIP = " Tip: without the strict range mode (strictRanges false, the default, in the flowsheet's solver or the request's options) the column is calculated here with the records extrapolated, and the extrapolations are listed in the warnings.";
function strictStartTip(e) {
  if (!e.message.includes(STRICT_START_TIP)) e.message += STRICT_START_TIP;
  return e;
}

/** Below this mole fraction a component is a trace, for the start values of a column only. */
const TRACE = 1e-3;
/** The bubble temperature for a column's start: without the traces where the full liquid has none (M1); and, with an
 *  equation of state, without the liquid-stability test where the start's liquid would split at its bubble point (a
 *  start value only, proposal 0029, step 1: CHEPTA-Lab's methanol column with PR + MHV1, whose first sweeps put a
 *  CO2-rich liquid on the condenser, at 185 K). The answer's own stability test of every stage is not changed. */
function startBubbleT(th) {
  return x => {
    try { return th.bubbleT(x); } catch (e) {
      if (e?.code === "PHASE_SPLIT" && th.bubbleTUnchecked) return th.bubbleTUnchecked(x);
      if (e?.code !== "NO_CONVERGENCE") throw e;
      const kept = x.map(v => (v >= TRACE ? v : 0)), s = sum(kept);
      if (!(s > 0) || kept.every((v, i) => v === x[i])) throw e;
      try { return th.bubbleT(kept.map(v => v / s)); } catch { throw e; }
    }
  };
}

/**
 * The non-condensable gases of a liquid or feed x, for a start value and for messages only
 * (docs/decisions/2026-12-22-03-rigorous-column-more-gas.md): the most components, by increasing critical temperature,
 * that can be taken out so that at the bubble point T of what is left each is above its critical temperature and has a
 * K-value above GAS_K.out (10, at infinite dilution there: the shortcut column's limit, decision 2026-12-22-02). T is
 * then the temperature a column of this feed works near: SRK hydrogen + methane (2 mol %) + benzene + toluene boils at
 * 164 K at 250 kPa with its gases and at 392 K without them (their K 747 and 201 there). The most, not the first set
 * that answers (as until 2026-12-22): hydrogen alone out leaves a liquid with methane that boils at 165 K, still a
 * temperature of no column of this feed. The K-value keeps a supercritical main component in: methane in ethane at
 * 1000 kPa has K 7.8, and the column that separates them works between their boiling points.
 * Returns { gases, T }, or null where there are none, or where a component has no critical temperature.
 */
function nonCondensable(th, x) {
  if (!th.Tc || th.Tc.some(t => t == null)) return null;
  const order = x.map((_, i) => i).filter(i => x[i] > 0).sort((a, b) => th.Tc[a] - th.Tc[b]);
  for (let k = order.length - 1; k > 0; k--) {
    const gases = order.slice(0, k), rest = x.map((v, i) => (gases.includes(i) ? 0 : v)), s = sum(rest);
    let T, K;
    try {
      T = th.bubbleT(rest.map(v => v / s));
      if (!(Number.isFinite(T) && th.Tc[order[k - 1]] < T)) continue;
      const xr = rest.map(v => Math.max(v / s, 1e-12));   // (the gases at infinite dilution)
      let y = xr;
      for (let e = 0; e < 10; e++) { K = th.lnK(xr, y, T).map(Math.exp); const w = xr.map((v, i) => v * K[i]), t = sum(w); y = w.map(v => v / t); }
    } catch (e) { if (!["NO_CONVERGENCE", "PHASE_SPLIT", "OUT_OF_RANGE"].includes(e?.code)) throw e; continue; }
    if (gases.every(i => K[i] > GAS_K.out)) return { gases, T };
  }
  return null;
}

/**
 * Whether T is the bubble point a liquid x reaches on heating: sum_i K_i x_i rises through 1 with the temperature there
 * (for the start for non-condensable gases only). A liquid with dissolved gases can have a second, lower root, where
 * the gases' K-values rise as the temperature falls (decision 2026-12-09-09: the bubble pressure has a minimum); the
 * bubble solver can land on it for a gas-rich start liquid (123.6 K for a toluene stage of the 2026-12-09 column, below
 * toluene's melting point), and a stage there would hold the column's start far from any solution.
 */
function onHeating(th, x, T) {
  const f = t => {
    let y = x.slice(), K = null;
    for (let k = 0; k < 5; k++) { K = th.lnK(x, y, t).map(Math.exp); const w = x.map((v, i) => v * K[i]), s = sum(w); y = w.map(v => v / s); }
    return Math.log(sum(x.map((v, i) => v * K[i])));
  };
  try { const a = f(T - 0.5), b = f(T + 0.5); return Number.isFinite(a) && Number.isFinite(b) ? b > a : true; } catch { return true; }
}

/** Each component's melting temperature and enthalpy of fusion (the databank's, from the NIST Chemistry WebBook or
 *  ChemSep, or the user's own), null where it has none (no open data); memoized per system. */
const FUSION = new WeakMap();
export function fusionOf(sys) {
  if (!FUSION.has(sys)) FUSION.set(sys, Array.from({ length: sys.n }, (_, i) => {
    let f = sys.fusion?.[i];
    if (f === undefined) { try { f = pure(sys.ids[i], { userData: sys.userData ?? undefined }).fusion; } catch { f = null; } }
    return f && f.Tm_K > 0 && f.Hfus_J_mol > 0 ? { Tm_K: f.Tm_K, Hfus_J_mol: f.Hfus_J_mol } : null;
  }));
  return FUSION.get(sys);
}

/**
 * Whether a start's stage temperature T lies below the freezing point of its liquid x (docs/decisions/2026-12-11-02-column-vf0-new-kij.md;
 * a start value only): some component i with melting data is in the liquid above its ideal solubility at T,
 * ln x_i > -(dH_fus,i / R T)(1 - T / T_m,i) (src/equilibrium/sle.js, sleRhs, with gamma_i = 1 and dCp = 0), so the
 * liquid could not exist there; the start's bubble temperature is a spurious root. A k_ij = a + b/T continued far below
 * its data can make one: SRK hydrogen + toluene, 1.4081 - 300.46/T (data at 293-575 K), is -1.2 at 115 K, and the
 * bubble solver found 115-123 K for toluene-rich stages of decision 2026-12-09-12's column, where toluene (T_m 177.975 K)
 * is solid. False where no component has melting data.
 */
export function belowFreezing(th, x, T) {
  const f = th.fusion;
  if (!f || !Number.isFinite(T)) return false;
  return x.some((xi, i) => f[i] && xi > 0 && T < f[i].Tm_K && Math.log(xi) > sleRhs(f[i].Tm_K, f[i].Hfus_J_mol, T));
}

/**
 * The start (see the file header): constant molar overflow, then the bubble-point method of Wang and Henke. Returns the
 * variables u, and a note when constant molar overflow gives no boil-up.
 */
function bubblePointStart(th, inp, fJ, HF, opts = {}) {
  if (inp.condenser !== "vapour_liquid") return bubblePointStartAt(th, inp, fJ, HF, opts, null);
  // the vapour + liquid condenser (proposal 0026): the vapour share of the distillate from its specification; for a
  // temperature, a start at a share of one half, then the share from a flash of that start's top vapour at the given
  // temperature (the vapour leaves, the liquid makes the reflux and the liquid distillate), and the start again
  const cs = inp.cspec;
  if (cs.kind !== "T_K") return bubblePointStartAt(th, inp, fJ, HF, opts, cs.kind === "vapour_share" ? cs.value : null);
  const first = bubblePointStartAt(th, inp, fJ, HF, opts, 0.5);
  const beta = startFlash(th, first.top.y, cs.value);
  // V1 = beta V2 with V2 = (R + 1) D, R the reflux over the whole distillate (with a reflux ratio given, L1 / U1 =
  // R / (1 - s), so the share s solves s = beta (R' (1 - s) + 1))
  const Rg = inp.specs.find(q => q.kind === "reflux_ratio")?.value;
  const s0 = Rg != null ? beta * (Rg + 1) / (1 + beta * Rg) : beta * (first.top.R + 1);
  return bubblePointStartAt(th, inp, fJ, HF, opts, Math.min(0.98, Math.max(0.02, s0)));
}

/** The vapour share of the distillate that starts the path by way of a vapour share (VIA_SHARE): the share from a flash
 *  of the bubble-point start's top vapour at the condenser's given temperature, as bubblePointStart takes it, within
 *  VIA_SHARE_BOUNDS (not its narrower bounds: the share of CHEPTA-Lab's methanol column is 0.8 %). */
function startShare(th, inp, fJ, HF) {
  const first = bubblePointStartAt(th, inp, fJ, HF, {}, 0.5);
  const beta = startFlash(th, first.top.y, inp.cspec.value);
  const Rg = inp.specs.find(q => q.kind === "reflux_ratio")?.value;
  const s0 = Rg != null ? beta * (Rg + 1) / (1 + beta * Rg) : beta * (first.top.R + 1);
  return Math.min(VIA_SHARE_BOUNDS[1], Math.max(VIA_SHARE_BOUNDS[0], s0));
}

/** The vapour fraction of z flashed at T and the column's pressure, by the adapter's K-values (for a start only). */
function startFlash(th, z, T) {
  let x = z.slice(), y = z.slice(), beta = 0.5;
  for (let k = 0; k < 60; k++) {
    const K = th.lnK(x, y, T).map(Math.exp);
    if (sum(z.map((v, i) => v * K[i])) <= 1) return 0;          // below the bubble point
    if (sum(z.map((v, i) => v / K[i])) <= 1) return 1;          // above the dew point
    const rr = b => sum(z.map((v, i) => v * (K[i] - 1) / (1 + b * (K[i] - 1))));
    let lo = 0, hi = 1;
    for (let q = 0; q < 60; q++) { const mid = (lo + hi) / 2; if (rr(mid) > 0) lo = mid; else hi = mid; }
    beta = (lo + hi) / 2;
    x = z.map((v, i) => v / (1 + beta * (K[i] - 1))); y = x.map((v, i) => v * K[i]);
    const sx = sum(x), sy = sum(y); x = x.map(v => v / sx); y = y.map(v => v / sy);
  }
  return beta;
}

/** The bubble-point start; s0 the vapour share of the distillate of a vapour + liquid condenser (null otherwise, or
 *  for a vapour flow given: then from that flow and the start's distillate). */
function bubblePointStartAt(th, inp, fJ, HF, { sweeps = 30, dTstop = 1e-3, R0 = null, noncondensable = false } = {}, s0 = null) {
  // a start value only: where a stage's bubble point is not found because of traces (a few ppm of CO or N2 with
  // Peng-Robinson, whose K-value grows as the temperature falls, so that the sum of K x stays above 1; CHEPTA-Lab's
  // methanol column, M1, 2026-11-14), it is taken without the components below TRACE of the liquid; Newton then
  // solves the stages with them
  const bubble0 = startBubbleT(th);
  // the start for non-condensable gases: the feeds at the bubble point of their condensable part (nonCondensable), and
  // in the sweeps a stage liquid without a bubble point keeps its temperature (`keep` below)
  const feedT = noncondensable ? x => nonCondensable(th, x)?.T ?? bubble0(x) : bubble0;
  th = { ...th, bubbleT: bubble0 };
  const keep = noncondensable, kept = new Set();
  const { N, F, feeds, specs } = inp, n = th.n, vl = inp.condenser === "vapour_liquid", total = inp.condenser !== "partial" && !vl;
  const z = fJ.reduce((a, f) => a.map((v, i) => v + f[i]), new Array(n).fill(0)).map(v => v / F);
  // the feeds' liquid fractions and a latent heat, at the bubble and dew points of the whole feed
  const Tb = feedT(z);
  // the start for non-condensable gases: the plausibility bound of its trial stage temperatures (decision 2026-12-12-01,
  // the maintainer's choice (a)). The feed's non-condensable gases are its components that are supercritical at its
  // bubble point (Tc < Tb, as in nonCondensable); a trial stage liquid whose bubble root lies below the highest of
  // their critical temperatures has condensed such a gas (a liquid of nearly pure hydrogen at 23.8 K, of methane at
  // 124 K, a toluene liquid holding 31 % hydrogen at 176.4 K, all found on the gas-rich trial liquids of a sweep), and is
  // not a liquid of this column: the root is rejected like one below the liquid's freezing point
  const gasTc = keep && th.Tc ? Math.max(-Infinity, ...z.map((v, i) => (v > 0 && th.Tc[i] != null && th.Tc[i] < Tb ? th.Tc[i] : -Infinity))) : -Infinity;
  const Kb = th.lnK(z, z, Tb).map(Math.exp);
  const yb = z.map((zi, i) => Kb[i] * zi), sb = sum(yb);
  const lambda = Math.max(th.hV(yb.map(a => a / sb), Tb) - th.hL(z, Tb), 1000);
  const q = feeds.map(f => {
    if (Number.isFinite(f.q)) return f.q;
    const Ff = sum(f.flows), zf = f.flows.map(v => v / Ff), Tf = feedT(zf);
    return 1 - (f.H_W / Ff - th.hL(zf, Tf)) / lambda;
  });
  const vapourFed = sum(feeds.map((f, k) => (1 - Math.min(1, Math.max(0, q[k]))) * sum(f.flows)));
  const get = k => specs.find(s => s.kind === k)?.value;
  // the side draws: what leaves as distillate and bottoms is the feed less them (Fn); U and W per stage
  const Fn = inp.Fnet, U = new Array(N).fill(0), W = new Array(N).fill(0);
  for (const d of inp.draws) (d.phase === "liquid" ? U : W)[d.stage] += d.rate;
  // (the vapour + liquid condenser: R below is the reflux over the whole distillate, L1 / (U1 + V1); a reflux ratio
  // given is L1 / U1, so R = R_given (1 - s), s the vapour share; the condenser condenses the reflux and U1 only)
  const flowsAt = sh => {
    let D = get("distillate_rate") ?? (get("bottoms_rate") != null ? Fn - get("bottoms_rate") : null);
    let R = get("reflux_ratio") != null ? get("reflux_ratio") * (vl ? 1 - sh : 1) : null;
    const top = Vt => (total ? Vt / D - 1 : Vt / D - 1);
    if (D == null) {
      if (R != null && get("boilup_ratio") != null) { const r = get("boilup_ratio"); D = (r * F + vapourFed) / (R + 1 + r); }
      else if (R != null && get("reboiler_duty") != null) D = (get("reboiler_duty") / lambda + vapourFed) / (R + 1);
      else if (get("condenser_duty") != null && get("boilup_ratio") != null) {
        const Vt = get("condenser_duty") / lambda, B = Math.max(Vt - vapourFed, 0.01 * F) / get("boilup_ratio"); D = F - B;
      }
    }
    D = Math.min(Math.max(D ?? 0.5 * Fn, 0.01 * Fn), 0.99 * Fn);
    const B = Fn - D;
    if (R == null) {
      if (get("condenser_duty") != null) R = get("condenser_duty") / lambda / D - (total ? 1 : vl ? 1 - sh : 0);
      else if (get("reboiler_duty") != null) R = top(get("reboiler_duty") / lambda + vapourFed);
      else if (get("boilup_ratio") != null) R = top(get("boilup_ratio") * B + vapourFed);
    }
    return { D, B, R };
  };
  let share = vl ? s0 ?? 0.5 : 0;
  let { D, B, R } = flowsAt(share);
  if (vl && s0 == null) {
    // a vapour distillate flow given: the share from it and the start's distillate, a few times (D may follow R)
    for (let k = 0; k < 5; k++) { share = Math.min(0.98, Math.max(0.02, inp.cspec.value / D)); ({ D, B, R } = flowsAt(share)); }
  }
  let boilupWarning = null;
  const Vb = (R + 1) * D - vapourFed;
  if (!(Vb > 0)) boilupWarning = `By constant molar overflow the boil-up would be ${fmt(Vb)} mol/s (the vapour above the feed, ${fmt((R + 1) * D)}, is less than the feed's own vapour, ${fmt(vapourFed)}): these specifications may have no column. Take a larger distillate or a larger reflux ratio (or a feed with less vapour).`;
  R = Math.max(R ?? R0 ?? 1, 0.05);
  // flows by constant molar overflow (feeds enter their stage as one stream)
  const L = new Array(N), V = new Array(N);
  // (S: the feeds less the side draws of the stages above j; a liquid draw lowers the liquid below it)
  let S = 0, Lc = R * D;
  for (let j = 0; j < N; j++) {
    feeds.forEach((f, k) => { if (f.stage === j) { Lc += q[k] * sum(f.flows); } });
    Lc -= U[j];
    if (j === 0) { L[0] = R * D; V[0] = vl ? share * D : D; continue; }
    V[j] = L[j - 1] + D - S;
    feeds.forEach(f => { if (f.stage === j) S += sum(f.flows); });
    S -= U[j] + W[j];
    L[j] = j === N - 1 ? B : Lc;
  }
  for (let j = 1; j < N; j++) V[j] = Math.max(V[j], 0.01 * F);
  for (let j = 1; j < N - 1; j++) L[j] = Math.max(L[j], 0.01 * F);
  if (vl) U[0] = (1 - share) * D;   // the liquid distillate, drawn from the condenser's liquid
  // compositions and temperatures by the bubble-point method, the vapour flows by the energy balances
  let x = Array.from({ length: N }, () => z.slice()), T = new Array(N).fill(Tb), y = x.map(r => r.slice());
  if (th.twoLiquids) {
    // two liquids: the compositions start on a straight line between estimates of the products (the distillate takes
    // the most volatile components first, by their K at the feed's bubble point), so that the stages below a decanter
    // start between its reflux and the bottoms; from the feed's composition everywhere the start lands on a
    // solution with two liquids on every stage
    const d = new Array(n).fill(0);
    let left = D;
    for (const i of Kb.map((k, i) => i).sort((a, b) => Kb[b] - Kb[a])) { d[i] = left > 0 ? Math.min(0.97 * F * z[i], left) : 0; left -= d[i]; }
    const dd = d.map(v => Math.max(v, 1e-6 * F)), bb = z.map((zi, i) => Math.max(F * zi - d[i], 1e-6 * F));
    const xD = dd.map(v => v / sum(dd)), xB = bb.map(v => v / sum(bb));
    x = x.map((_, j) => xD.map((a, i) => a + (xB[i] - a) * j / (N - 1)));
    T = x.map(v => th.bubbleT(v));
    y = x.map(r => r.slice());
  }
  const Kof = j => th.lnK(x[j], y[j], T[j]).map(Math.exp);
  let K = x.map((_, j) => Kof(j));
  const sweep = () => {
    for (let s = 0; s < sweeps; s++) {
      const xn = Array.from({ length: N }, () => new Array(n));
      for (let i = 0; i < n; i++) {
        const a = [], b = [], c = [], d = [];
        for (let j = 0; j < N; j++) {
          const Kj = j === 0 && total ? 1 : K[j][i];
          a.push(j > 0 ? L[j - 1] : 0);
          b.push(-(L[j] + U[j] + (V[j] + W[j]) * Kj));
          c.push(j < N - 1 ? V[j + 1] * K[j + 1][i] : 0);
          d.push(-fJ[j][i]);
        }
        tridiagonal(a, b, c, d).forEach((v, j) => { xn[j][i] = Number.isFinite(v) ? Math.max(v, 1e-30) : x[j][i]; });
      }
      let dT = 0;
      for (let j = 0; j < N; j++) {
        const s0 = sum(xn[j]); x[j] = xn[j].map(v => v / s0);
        let Tn;
        if (keep) {
          try { Tn = th.bubbleT(x[j]); } catch (e) { if (e?.code !== "NO_CONVERGENCE" && e?.code !== "OUT_OF_RANGE") throw e; Tn = null; }
          if (Tn == null || Tn < gasTc || !onHeating(th, x[j], Tn) || belowFreezing(th, x[j], Tn)) { Tn = T[j]; kept.add(j); }
        }
        else Tn = th.bubbleT(x[j]);
        dT = Math.max(dT, Math.abs(Tn - T[j])); T[j] = Tn;
        for (let k = 0; k < 5; k++) { const Kj = th.lnK(x[j], y[j], T[j]).map(Math.exp); const w = x[j].map((v, i) => v * Kj[i]), sw = sum(w); y[j] = w.map(v => v / sw); K[j] = Kj; }
      }
      if (dT < dTstop) break;
    }
  };
  sweep();
  const Lsum = new Array(N).fill(0);   // feeds less side draws, up to and including stage j
  feeds.forEach(f => { for (let j = f.stage; j < N; j++) Lsum[j] += sum(f.flows); });
  inp.draws.forEach(d => { for (let j = d.stage; j < N; j++) Lsum[j] -= d.rate; });
  for (let pass = 0; pass < 8; pass++) {
    const hL = x.map((v, j) => th.hL(v, T[j])), hV = y.map((v, j) => th.hV(v, T[j]));
    const Vn = V.slice(), Ln = L.slice();
    Vn[1] = L[0] + D;
    let ok = true;
    for (let j = 1; j < N - 1; j++) {
      // stage j: L_j-1 h_L,j-1 + V_j+1 h_V,j+1 + H_F,j = L_j h_L,j + V_j h_V,j, with L_j = V_j+1 + S_j - D
      const Lprev = j === 1 ? L[0] : Vn[j] + Lsum[j - 1] - D;
      const num = (Vn[j] + W[j]) * hV[j] + (Lsum[j] - D + U[j]) * hL[j] - Lprev * hL[j - 1] - HF[j];
      const den = hV[j + 1] - hL[j];
      Vn[j + 1] = num / den;
      Ln[j] = Vn[j + 1] + Lsum[j] - D;
      if (!(Vn[j + 1] > 0 && Ln[j] > 0)) { ok = false; break; }
    }
    if (!ok) break;
    const ch = Math.max(...Vn.map((v, j) => Math.abs(v - V[j]) / F));
    for (let j = 1; j < N; j++) V[j] = Vn[j];
    for (let j = 1; j < N - 1; j++) L[j] = Ln[j];
    sweep();
    if (ch < 1e-6) break;
  }
  // (the vapour + liquid condenser: one more slot per stage, U1 / L1 on stage 1 and 1 elsewhere; see solveCascade)
  const w = 2 * n + 1 + (vl ? 1 : 0);
  const u = new Float64Array(N * w);
  for (let j = 0; j < N; j++) {
    const o = j * w;
    for (let i = 0; i < n; i++) {
      u[o + i] = Math.max(L[j] * x[j][i], 1e-30 * F);
      u[o + n + i] = Math.max((j === 0 && total ? D * x[0][i] : V[j] * y[j][i]), 1e-30 * F);
    }
    u[o + 2 * n] = T[j];
    if (vl) u[o + 2 * n + 1] = j === 0 ? U[0] / L[0] : 1;
  }
  if (inp.decanter) {
    // the condensate split at its bubble point: the chosen liquid is the reflux, the other the distillate
    const liq = th.liquids(x[0], T[0], L[0] + D, 0);
    if (!liq) { boilupWarning = `${boilupWarning ? `${boilupWarning} ` : ""}At the start the condensate holds one liquid, so the decanter would have nothing to separate.`; return { u, boilupWarning, noSplit: true }; }
    else {
      const r = liq[inp.refluxLiquid], d = liq[inp.refluxLiquid === "light" ? "heavy" : "light"];
      for (let i = 0; i < n; i++) { u[i] = Math.max(r.flow * r.x[i], 1e-30 * F); u[n + i] = Math.max(d.flow * d.x[i], 1e-30 * F); }
    }
  }
  // the stages the start put below their liquid's freezing point (belowFreezing): such a start is a failed bubble-point
  // start for the start for non-condensable gases (solveCascade), not a change of this start
  const frozen = keep ? [] : T.map((t, j) => (belowFreezing(th, x[j], t) ? j : -1)).filter(j => j >= 0);
  return { u, boilupWarning, top: { y: y[1].slice(), R }, kept: [...kept].sort((a, b) => a - b), frozen, hottest: Math.max(...T) };
}

/** The entrainer start's search for the heterogeneous azeotrope: at most this many steps of the distillation line, and
 *  the largest change of a mole fraction in one step at which the line has reached it (this project's choices). */
const AZEOTROPE_STEPS = 500, AZEOTROPE_TOL = 1e-10;

/**
 * The entrainer start of a column with a decanter (proposal 0025, step 1; docs/decisions/2026-11-18-03-entrainer-start.md),
 * tried where every bubble-point start's condensate holds one liquid, and as the very last attempt of any decanter
 * column where every other attempt failed (decision 2026-11-18-04). The initial profile is built the way the
 * open sources describe for heterogeneous azeotropic columns, from a few compositions with the stages between them
 * interpolated linearly:
 *  - N. Bekiaris, "Multiple steady states in distillation", PhD thesis, California Institute of Technology, 1995,
 *    section 4.4.5, pp. 194-202 (free to read, CaltechTHESIS / CDS technical report 95-016,
 *    https://resolver.caltech.edu/CaltechCDSTR:1995.016, read 2026-11-18): the initial profiles of a heterogeneous
 *    azeotropic column given to Aspen Plus, built from the singular points the profile visits (the azeotrope at the
 *    top), the distillate and the bottoms "selected so that the material balances are (approximately) satisfied", and
 *    "linear interpolation between the two end compositions of each section", which "Aspen Plus performs ...
 *    automatically, so we typically have to specify the composition of only three to six trays";
 *  - The ChemSep Book (H. A. Kooijman and R. Taylor, 2nd ed., 2006, public domain, section 13.4.10, "User
 *    Initialization", p. 217): profiles given at a few stages, linear interpolation between them, missing flows by
 *    constant molar overflow.
 * Here the given compositions are:
 *  1. the top vapour: the minimum-boiling azeotrope reached from the combined feed by the distillation line at total
 *     reflux (x -> the vapour of x at its bubble point, repeated; the model's ternary heterogeneous azeotrope for
 *     water + ethanol + cyclohexane, as test/columns-heteroazeotropic.test.js finds it). It must be heterogeneous: its
 *     condensate splits into two liquids at its bubble point (the three-phase flash of the two-liquid adapter);
 *  2. the decanter: that condensate's two liquids, the reflux the chosen one and the distillate the other; the reflux
 *     ratio is their ratio (the lever rule of the tie line through the top vapour);
 *  3. the bottoms by the material balance with the distillate flow of the specification (a product flow; with a
 *     boil-up ratio or a reboiler duty, from constant molar overflow as in bubblePointStart);
 *  4. the vapours between: linear from the azeotrope (stage 2) to the feed's bubble vapour (the feed stage) and from
 *     there to the bottoms' bubble vapour (the reboiler); each stage's liquid from its component balance at constant
 *     molar overflow (the operating lines: l_j = v_j+1 - d + the feeds down to stage j), so that the start meets the
 *     material balances; its temperature at its liquid's bubble point and its vapour the bubble vapour (the two-liquid
 *     adapter: where the liquid splits, the vapour in equilibrium with both liquids).
 * Only a start: Newton then solves the MESH equations. Heterogeneous azeotropic columns can have several steady states
 * at one specification (Bekiaris 1995, chapters 3 and 4; The ChemSep Book, section 1.6.5: "There are no less than
 * three solutions for this set of specifications" for ethanol + water + benzene); which one a start reaches is not
 * chosen by it. Not built for side draws or a feed into the decanter. Returns { u, R, azeotrope } or { why }.
 */
function entrainerStart(th, inp, fJ, HF) {
  if (inp.draws.length) return { why: "it is not built for side draws" };
  th = { ...th, bubbleT: startBubbleT(th) };
  const { N, F, feeds, specs } = inp, n = th.n, Fn = inp.Fnet;
  const z = fJ.reduce((a, f) => a.map((v, i) => v + f[i]), new Array(n).fill(0)).map(v => v / F);
  const bubble = (x, j) => {
    const T = th.bubbleT(x), w = th.lnK(x, x, T, j).map((v, i) => Math.exp(v) * x[i]), s = sum(w);
    return { T, y: w.map(v => v / s) };
  };
  // 1. the azeotrope at the end of the distillation line from the feed
  let a = z.slice(), done = false;
  for (let k = 0; k < AZEOTROPE_STEPS && !done; k++) {
    const y = bubble(a, -5).y;
    done = Math.max(...y.map((v, i) => Math.abs(v - a[i]))) < AZEOTROPE_TOL;
    a = y;
  }
  if (!done) return { why: `the distillation line from the feed did not reach an azeotrope in ${AZEOTROPE_STEPS} steps` };
  const Ta = th.bubbleT(a);
  // 2. the decanter on the tie line through the top vapour
  const liq = th.liquids(a, Ta, 1, -5);
  if (!liq) return { why: `the azeotrope the feed's distillation line reaches (${a.map(v => fmt(v)).join(", ")}, ${fmt(Ta)} K) is homogeneous: its condensate holds one liquid` };
  const other = inp.refluxLiquid === "light" ? "heavy" : "light";
  // a bottoms fraction among the MESH equations (proposal 0025, step 2) fixes no product flow: the distillate flow
  // from that component's balance (step 3), the bottoms "selected so that the material balances are (approximately)
  // satisfied" (Bekiaris 1995, section 4.4.5); a mass fraction is taken as a mole fraction with the mean molar mass of
  // the feed's other components (only a start)
  const fr = specs.find(s => s.kind === "bottoms_fraction");
  let xbSpec = null;
  if (fr) {
    xbSpec = fr.value;
    if (fr.basis === "mass") {
      const rest = z.reduce((s1, v, i) => (i === fr.i ? s1 : s1 + v), 0), Mrest = z.reduce((s1, v, i) => (i === fr.i ? s1 : s1 + v * fr.MW[i]), 0) / rest;
      xbSpec = (xbSpec / fr.MW[fr.i]) / (xbSpec / fr.MW[fr.i] + (1 - xbSpec) / Mrest);
    }
  }
  const rl = liq[inp.refluxLiquid], dl = liq[other];
  const R = rl.flow / dl.flow;
  // 3. the products: the distillate flow from the specification
  const get = k => specs.find(s => s.kind === k)?.value;
  const Tb = th.bubbleT(z), yb = bubble(z, -5).y;
  const lambda = Math.max(th.hV(yb, Tb) - th.hL(z, Tb), 1000);
  const q = feeds.map(f => {
    if (Number.isFinite(f.q)) return Math.min(1, Math.max(0, f.q));
    const Ff = sum(f.flows), zf = f.flows.map(v => v / Ff);
    return Math.min(1, Math.max(0, 1 - (f.H_W / Ff - th.hL(zf, th.bubbleT(zf))) / lambda));
  });
  const vapourFed = sum(feeds.map((f, k) => (1 - q[k]) * sum(f.flows)));
  let D = get("distillate_rate") ?? (get("bottoms_rate") != null ? Fn - get("bottoms_rate") : null);
  if (D == null && get("boilup_ratio") != null) D = (get("boilup_ratio") * Fn + vapourFed) / (R + 1 + get("boilup_ratio"));
  if (D == null && get("reboiler_duty") != null) D = (get("reboiler_duty") / lambda + vapourFed) / (R + 1);
  if (D == null && fr) {
    const t = (z[fr.i] - xbSpec) / (dl.x[fr.i] - xbSpec);
    if (Number.isFinite(t) && t > 0 && t < 1) D = t * Fn;
  }
  D = Math.min(Math.max(D ?? specs.find(s => MESH_SPECS.includes(s.kind))?.startD ?? 0.5 * Fn, 0.01 * Fn), 0.99 * Fn);
  const B = Fn - D, d = dl.x.map(v => v * D);
  const b = z.map((v, i) => Math.max(F * v - d[i], 1e-8 * F)), xB = b.map(v => v / sum(b));
  // 4. the profile: flows by constant molar overflow, the vapours interpolated, the liquids by the operating lines
  const f = feeds.reduce((p, c) => (sum(c.flows) > sum(p.flows) ? c : p)).stage;
  const yF = bubble(z, -5).y, yB = bubble(xB, N - 1).y;
  const lin = (p, r, t) => p.map((v, i) => v + (r[i] - v) * t);
  const L = new Array(N), V = new Array(N), x = new Array(N), y = new Array(N), T = new Array(N);
  let Lc = R * D, Vc = (R + 1) * D;
  const fed = new Array(n).fill(0);
  for (let j = 0; j < N; j++) {
    feeds.forEach((fd, k) => { if (fd.stage === j) { Lc += q[k] * sum(fd.flows); } });
    V[j] = j === 0 ? D : Vc;
    feeds.forEach((fd, k) => { if (fd.stage === j) Vc -= (1 - q[k]) * sum(fd.flows); });
    L[j] = j === 0 ? R * D : j === N - 1 ? B : Lc;
    if (j > 0) y[j] = j <= f ? lin(a, yF, (j - 1) / Math.max(f - 1, 1)) : lin(yF, yB, (j - f) / (N - 1 - f));
  }
  x[0] = rl.x.slice(); T[0] = Ta;
  for (let j = 1; j < N; j++) {
    // the balance of stages 1 to j: what enters (the vapour from below, the feeds) less the distillate
    fJ[j].forEach((v, i) => { fed[i] += v; });
    const l = j === N - 1 ? b : y[j + 1].map((v, i) => Math.max(V[j + 1] * v - d[i] + fed[i], 1e-8 * F));
    x[j] = l.map(v => v / sum(l));
  }
  for (let j = 1; j < N; j++) { const r = bubble(x[j], j); T[j] = r.T; y[j] = r.y; }
  const u = new Float64Array(N * (2 * n + 1));
  for (let j = 0; j < N; j++) {
    const o = j * (2 * n + 1);
    for (let i = 0; i < n; i++) {
      u[o + i] = Math.max(L[j] * x[j][i], 1e-30 * F);
      u[o + n + i] = Math.max(j === 0 ? d[i] : V[j] * y[j][i], 1e-30 * F);
    }
    u[o + 2 * n] = T[j];
  }
  return { u, R, azeotrope: { x: a, T_K: Ta } };
}

/** Wide-boiling: the volatile components' K-values at the feeds' mean temperature span more than WIDE_BOILING (the usual
 *  rule: the bubble-point method for narrow-boiling mixtures, sum-rates for wide-boiling ones, such as an absorber's
 *  light gas and its solvent). Only the order of the two starts depends on it. */
const WIDE_BOILING = 1000;
function wideBoiling(th, inp, fJ) {
  const z = fJ.reduce((a, f) => a.map((v, i) => v + f[i]), new Array(th.n).fill(0)).map(v => v / inp.F);
  const Ts = inp.feeds.map(f => f.T_K).filter(Number.isFinite);
  try {
    const T = Ts.length ? sum(Ts) / Ts.length : th.bubbleT(z);
    const lnK = th.lnK(z, z, T).filter((v, i) => z[i] > 0 && !th.nonvolatile?.[i]);
    return Math.max(...lnK) - Math.min(...lnK) > Math.log(WIDE_BOILING);
  } catch { return true; }
}

/**
 * The start of a column without a condenser (absorber, stripper, reboiled stripper): the sum-rates method of
 * Burningham and Otto as DWSIM's source documents it (DWSIM, GPL-3.0, DWSIM.UnitOperations/UnitOperations/
 * RigorousColumnSolvers/SumRates.vb, branch "windows", https://github.com/DanWBR/dwsim, read 2026-10-30), written anew
 * and simplified: the component balances as one tridiagonal system per component at fixed K and flows (the stripping
 * factors S_ij = K_ij V_j / L_j), each stage's liquid flow the sum of its component flows ("sum rates"), the vapour
 * flows from the total balances, and each stage's temperature from its energy balance (here one stage at a time, by
 * Newton's method on that stage's temperature with its neighbours held, a simplification of the method's simultaneous
 * correction), or, as a second start, each stage at its liquid's bubble point (the bubble-point method's temperatures,
 * which suit a narrow-boiling stripper better). The flows start at constant molar overflow from the feeds' liquid fractions (q, or a liquid feed at the
 * top and a vapour feed at the bottom), the temperatures between the feeds' (T_K) at the top and the bottom. Only a
 * first guess: Newton's method on all MESH equations follows.
 */
export function sumRatesStart(th, inp, fJ, HF, { sweeps = 40, temperatures = "energy" } = {}) {
  const { N, F, feeds, hasReboiler, slot } = inp, n = th.n;
  const z = fJ.reduce((a, f) => a.map((v, i) => v + f[i]), new Array(n).fill(0)).map(v => v / F);
  const q = feeds.map(f => (Number.isFinite(f.q) ? Math.min(1, Math.max(0, f.q)) : f.stage === N - 1 && N > 1 && feeds.length > 1 ? 0 : 1));
  const FL = sum(feeds.map((f, k) => q[k] * sum(f.flows))), FV = F - FL;
  const avg = w => { const a = new Array(n).fill(0); let t = 0; feeds.forEach((f, k) => { const s = w(k); t += s * sum(f.flows); f.flows.forEach((v, i) => { a[i] += s * v; }); }); return t > 0 ? a.map(v => v / t) : z.slice(); };
  const zL = avg(k => q[k]), zV = avg(k => 1 - q[k]);
  // a vapour holds no nonvolatile component: the latent heat of the liquid feed's volatile part
  const nvol = th.nonvolatile ?? null, zLv = nvol ? (w => w.map(v => v / sum(w)))(zL.map((v, i) => (nvol[i] ? 0 : v))) : zL;
  // temperatures: the feeds' where given, else the bubble point of the liquid feed
  let Tguess = null;
  try { Tguess = th.bubbleT(zL); } catch { Tguess = null; }
  const withT = feeds.filter(f => Number.isFinite(f.T_K));
  const Tof = sel => { const g = withT.filter(sel); return g.length ? sum(g.map(f => f.T_K)) / g.length : null; };
  const Ttop = Tof(f => f.stage === 0) ?? Tof(() => true) ?? Tguess ?? 350;
  let Tbot = Tof(f => f.stage === N - 1) ?? Ttop;
  if (hasReboiler && Tguess != null) Tbot = Math.max(Tbot, Tguess);
  let T = Array.from({ length: N }, (_, j) => Ttop + (Tbot - Ttop) * (N > 1 ? j / (N - 1) : 0));
  // the boil-up and the bottoms from the reboiler's specification
  let Vb = 0, B = FL;
  if (hasReboiler) {
    const s = slot[1], lam = Math.max(th.hV(zLv, T[N - 1]) - th.hL(zLv, T[N - 1]), 1000);
    if (s.kind === "boilup_ratio") { B = FL / (1 + s.value); Vb = s.value * B; }
    else if (s.kind === "reboiler_duty") { Vb = s.value / lam; B = FL - Vb; }
    else if (s.kind === "bottoms_rate") { B = s.value; Vb = FL - B; }
    else if (s.kind === "distillate_rate") { B = F - s.value; Vb = FL - B; }
    B = Math.min(Math.max(B, 0.01 * F), 0.99 * F); Vb = Math.max(FL - B, 0.01 * F);
  }
  const Fabove = new Array(N).fill(0);   // the feeds entering stages 0 .. j
  feeds.forEach(f => { for (let j = f.stage; j < N; j++) Fabove[j] += sum(f.flows); });
  const Vfeed = new Array(N).fill(0);
  feeds.forEach((f, k) => { Vfeed[f.stage] += (1 - q[k]) * sum(f.flows); });
  const V = new Array(N), L = new Array(N);
  for (let j = N - 1; j >= 0; j--) V[j] = (j === N - 1 ? Vb : V[j + 1]) + Vfeed[j];
  const floor = 1e-3 * F;
  for (let j = 0; j < N; j++) L[j] = Math.max(j === N - 1 ? F - V[0] : V[j + 1] + Fabove[j] - V[0], floor);
  for (let j = 0; j < N; j++) V[j] = Math.max(V[j], floor);
  let x = Array.from({ length: N }, () => zL.slice()), y = Array.from({ length: N }, () => zV.slice());
  const lnKs = j => th.lnK(x[j], y[j], T[j], j);
  for (let s = 0; s < sweeps; s++) {
    const K = x.map((_, j) => lnKs(j).map(Math.exp));
    if (!K.every(k => k.every(Number.isFinite))) break;
    // the component balances at fixed K and flows: l_i,j-1 + S_i,j+1 l_i,j+1 + f_ij - (1 + S_ij) l_ij = 0
    const l = Array.from({ length: N }, () => new Array(n));
    for (let i = 0; i < n; i++) {
      const a = [], b = [], c = [], d = [];
      for (let j = 0; j < N; j++) {
        a.push(j > 0 ? 1 : 0);
        b.push(-(1 + K[j][i] * V[j] / L[j]));
        c.push(j < N - 1 ? K[j + 1][i] * V[j + 1] / L[j + 1] : 0);
        d.push(-fJ[j][i]);
      }
      tridiagonal(a, b, c, d).forEach((v, j) => { l[j][i] = Number.isFinite(v) ? Math.max(v, 1e-30 * F) : L[j] * x[j][i]; });
    }
    const v = l.map((r, j) => r.map((li, i) => K[j][i] * V[j] / L[j] * li));
    // sum rates: the liquid flows; the vapour flows from the total balances (the bottoms held by the reboiler's guess)
    const Ln = l.map(sum);
    if (hasReboiler) Ln[N - 1] = B;
    const Vn = new Array(N);
    Vn[0] = Math.max(F - Ln[N - 1], floor);
    for (let j = 1; j < N; j++) Vn[j] = Math.max(Ln[j - 1] - Fabove[j - 1] + Vn[0], floor);
    let change = 0;
    for (let j = 0; j < N; j++) {
      const sl = sum(l[j]), sv = sum(v[j]);
      x[j] = l[j].map(a => a / sl); y[j] = v[j].map(a => a / sv);
      change = Math.max(change, Math.abs(Ln[j] - L[j]) / F, Math.abs(Vn[j] - V[j]) / F);
      L[j] = Math.max(Ln[j], floor); V[j] = Vn[j];
    }
    // the temperatures from the energy balances, one stage at a time (the reboiler at its liquid's bubble point)
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < N; j++) {
        if ((hasReboiler && j === N - 1) || temperatures === "bubble") { try { const Tb = th.bubbleT(x[j]); if (Number.isFinite(Tb)) T[j] = Tb; } catch { /* keep */ } continue; }
        const E = t => HF[j] + (j > 0 ? L[j - 1] * th.hL(x[j - 1], T[j - 1]) : 0) + (j < N - 1 ? V[j + 1] * th.hV(y[j + 1], T[j + 1]) : 0)
          - L[j] * th.hL(x[j], t) - V[j] * th.hV(y[j], t);
        try {
          const e0 = E(T[j]), d = (E(T[j] + 0.01) - e0) / 0.01;
          // an energy balance that does not depend on the temperature (constant molar overflow) cannot set it: the
          // stage's liquid at its bubble point then, as in the bubble-point method
          if (Number.isFinite(e0) && Number.isFinite(d) && d < -1e-9 * (L[j] + V[j])) {
            // a step that leaves the range of the K-values (a record or correlation that stops there) is halved
            let dT = Math.max(-10, Math.min(10, -e0 / d));
            const inRange = t => { try { return th.lnK(x[j], y[j], t, j).every(Number.isFinite) && Number.isFinite(E(t)); } catch { return false; } };
            for (let h = 0; h < 10 && !inRange(T[j] + dT); h++) dT /= 2;
            if (!inRange(T[j] + dT)) dT = 0;
            change = Math.max(change, Math.abs(dT) / 100); T[j] += dT;
          }
          else { const Tb = th.bubbleT(x[j]); if (Number.isFinite(Tb)) { change = Math.max(change, Math.abs(Tb - T[j]) / 100); T[j] = Tb; } }
        } catch { /* a temperature outside the records: kept */ }
      }
    }
    if (change < 1e-7) break;
  }
  const u = new Float64Array(N * (2 * n + 1));
  for (let j = 0; j < N; j++) {
    const o = j * (2 * n + 1);
    for (let i = 0; i < n; i++) { u[o + i] = Math.max(L[j] * x[j][i], 1e-30 * F); u[o + n + i] = Math.max(V[j] * y[j][i], 1e-30 * F); }
    u[o + 2 * n] = T[j];
  }
  return { u, boilupWarning: null };
}
