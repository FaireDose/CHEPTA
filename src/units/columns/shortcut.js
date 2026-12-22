/**
 * The shortcut column (proposal 0015, Part I, section 1; milestone M1): the method of Fenske, Underwood and Gilliland
 * for a light and a heavy key, at constant relative volatility and constant molar overflow.
 *
 * The equations, as the open source code of DWSIM documents them (DWSIM, GPL-3.0, file
 * DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb, branch "windows",
 * https://github.com/DanWBR/dwsim/blob/windows/DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb, read
 * 2026-10-29). The original articles (Fenske 1932, Underwood 1948, Gilliland 1940, Eduljee 1975) are paywalled and not
 * used. Written anew from the equations (not translated from DWSIM's code), and checked against the independent
 * reference validation/python/reference_fug.py (test/columns-shortcut.test.js):
 *
 *   Fenske, minimum stages at total reflux (DWSIM: "Nmin calculation (Fenske)"):
 *       N_min = ln[(d_LK / b_LK) (b_HK / d_HK)] / ln(alpha_LK / alpha_HK)
 *   Fenske, the distribution of a non-key i (DWSIM: "calculate nonkeys distribution"):
 *       d_i / b_i = (d_HK / b_HK) (alpha_i / alpha_HK)^N_min
 *   Underwood, minimum reflux (DWSIM: "calculate minimum reflux by Underwood's method", rminfunc), the root theta
 *   between alpha_HK and alpha_LK:
 *       sum_i alpha_i z_i / (alpha_i - theta) = 1 - q,      R_min = sum_i alpha_i x_D,i / (alpha_i - theta) - 1
 *   Gilliland's correlation in Eduljee's form (DWSIM: "actual number of stages by Gilliland's method"):
 *       X = (R - R_min) / (R + 1),   Y = 0.75 (1 - X^0.5668),   N = (Y + N_min) / (1 - Y)
 *   The feed stage (DWSIM: "optimum feed stage by Fenske's method"):
 *       N_min,S = ln[(z_LK / z_HK) (x_B,HK / x_B,LK)] / ln(alpha_LK / alpha_HK),   N_S = N_min,S N / N_min
 *   The feed's liquid fraction (DWSIM: q = 1 + (H_bub - H) / (H_dew - H_bub), the same as):
 *       q = (H_dew - H_F) / (H_dew - H_bub)     (saturated vapour and liquid of the feed's composition at the column's P)
 *   The duties (DWSIM: "temperatures and heat duties"): total condenser Q_C = (L + D)(h_V,sat - h_L,sat) of the
 *   distillate's composition; partial condenser, the energy balance around it (below); reboiler from the energy
 *   balance, Q_R = D h_D + B h_B + Q_C - F h_F.
 *   The partial condenser (decision docs/decisions/2026-12-22-01-shortcut-partial-condenser.md; not DWSIM's form): it
 *   is an equilibrium stage, so the distillate y_D is a vapour at its dew point T_1, the reflux the liquid x_1 in
 *   equilibrium with it, and the vapour from the stage below, y_2 = (L x_1 + D y_D) / (L + D), at its own dew point T_2:
 *       Q_C = (L + D) h_V(y_2, T_2) - L h_L(x_1, T_1) - D h_V(y_D, T_1)
 *   DWSIM (the file above, read again 2026-12-22) takes the same dew point for the distillate but gives the reflux the
 *   distillate's composition, m_Qc = -(HL - HD) * L / 1000 with HL its saturated liquid (a pressure-vapour fraction
 *   flash at 0): Q_C = L (h_V,sat - h_L,sat). That liquid need not exist (dissolved light gases have no bubble point at
 *   P) and is not the condensate; CHEPTA used the form until 2026-12-22.
 *   The section flows by constant molar overflow: L = R D, V = (R + 1) D above the feed; L' = L + q F,
 *   V' = V - (1 - q) F below it.
 *
 * A pressure drop (finding T3-3 of CHEPTA-Lab; decision docs/decisions/2026-12-09-11-shortcut-pressure-drop.md): the
 * pressures as the same DWSIM file uses its condenser and reboiler pressures (m_condenserpressure, m_boilerpressure;
 * branch "windows", read 2026-12-09): the distillate's temperature and the condenser's duty at the condenser (top)
 * pressure, the bottoms' temperature at the reboiler (bottom) pressure, the reboiler's duty from the energy balance with
 * those products; the K-values for the relative volatilities of Fenske and Underwood, and q, at the feed's conditions
 * ("K = feed.PropertyPackage.DW_CalcKvalue(z, T, P)" with the feed's T and P). CHEPTA takes them at the feed's bubble
 * point (as without a pressure drop), at the feed's pressure held within [top, bottom] (this project's choice, so that
 * without a pressure drop the column's single pressure is used, as before). The textbook alternative, a geometric
 * average of the top's and the bottom's relative volatility for Fenske (Wankat, Separation Process Engineering, 5th
 * ed., 2022, section 7.1, Eqs. 7-8b and 7-15; the chapter is free to read on the publisher's site informit.com,
 * article p=3167983), was not taken: it would change the results of a column without a pressure drop. The block does
 * the pressures (column.js, solveShortcut); this file works on the relative volatilities it is given.
 *
 * Dissolved light gases in the feed (decision docs/decisions/2026-12-22-02-shortcut-feed-reference.md). A little gas pulls
 * the feed's own bubble point far below every temperature in the column (0.4 mol % of hydrogen and methane in benzene +
 * toluene: 312 K, the column's top at 386 K), where the keys' volatility is too high and the design far too small. In
 * the column the gas leaves with the vapour at the feed stage and hardly reaches the liquid. So q and the relative
 * volatilities are taken at the bubble point of the feed WITHOUT its non-condensable gases:
 *  - Which components: those with a lower critical temperature than the light key (never a key) whose K-value, at infinite
 *    dilution in the rest of the feed at the rest's bubble point, is above GAS_K.kept = 5; from GAS_K.out = 10 on they
 *    are left out whole, between the two in proportion to ln K, so that no small change of the feed, T or P makes the
 *    design jump. K, not the critical temperature, decides, because it says how much of the component is vapour at the
 *    column's own conditions: propane (T_c 370 K) in benzene + toluene at 101 kPa is below its critical temperature and
 *    has K = 38. The two limits are this project's choice, not a published rule. A component with K up to 5 is an
 *    ordinary light non-key: the reference is then the feed's bubble point, as in a feed without gases.
 *  - q, from an enthalpy balance on the whole feed F = C + G (C kept in the reference liquid, G left out):
 *        q F = C (H_V - H_F) / (H_V - H_L*),
 *    H_F the feed's own enthalpy flow (partly vapour or not), H_V the whole feed as saturated vapour, H_L* the C as
 *    saturated liquid and the G as vapour at the same temperature. The three hold the same material, so nothing is lost
 *    between two mixtures; only C can condense. For G = 0 it is the q above.
 *  - The gases keep their volatility (at infinite dilution) in Fenske and Underwood, their flow in F and z, and leave in
 *    the distillate. As their volatility grows, Underwood's equations tend to those of the gas-free feed with the gas
 *    added to the vapour, so a trace of gas changes the design in proportion to its amount.
 *  - Where it holds: at the shortcut's stages and reflux the rigorous column recovers as much as without gas, or more, with gas
 *    up to two thirds of the distillate (more gas cools the top and raises the volatility there, which the reference does not count). Above
 *    GAS_SHARE_LIMIT = 0.5 the column warns.
 *  - The alternatives: DWSIM (the file above, read again 2026-12-22) takes K at the feed's own T and P and treats no gas
 *    apart; a subcooled feed then gives a volatility too high as well. The mean of the top's and the bottom's volatility
 *    (Wankat, above) is as steady against gas, but changes every column without gases.
 *
 * Conventions (validation/data/columns/README.md): alpha relative to the heavy key; N and N_min count equilibrium
 * stages, the partial reboiler included, a total condenser not (a partial condenser is an equilibrium stage). Stages
 * are numbered from the top, 1 the condenser.
 *
 * Where it holds, and where it refuses (fail loudly):
 *  - the relative volatilities are taken at the feed's bubble point, without its non-condensable gases (above); the method assumes they are constant. The keys' relative volatility is also evaluated at the top
 *    (the distillate's bubble point with a total condenser, its dew point with a partial one) and the bottom (the bottoms' bubble point): where it falls to 1 or below, the keys
 *    form an azeotrope (or a pinch) inside the column and no column reaches the recoveries: refused (BAD_INPUT); where
 *    it changes by more than VOLATILITY_TOLERANCE between the top, the feed and the bottom, a VOLATILITY_VARIES
 *    warning says by how much (the 20 % is this project's choice, not a published rule);
 *  - a reflux ratio at or below Underwood's minimum: refused, naming R_min (Gilliland's X would be zero or negative);
 *  - a boil-up of zero or less (V' <= 0): refused, naming the specifications to change;
 *  - a non-key whose volatility lies between the keys: Underwood then needs several roots, not built: refused
 *    (NOT_AVAILABLE; choose adjacent keys);
 *  - recoveries that give N_min <= 0 (the light key is not enriched in the distillate): refused.
 *
 * Units: whatever unit the flows come in (the block uses kmol/h); T in K, P in kPa.
 */
import { fail } from "../../util/errors.js";

/** The relative change of the keys' volatility, between the top, the feed and the bottom, above which the column warns. */
export const VOLATILITY_TOLERANCE = 0.2;

/** The K-values between which a lighter component passes from the shortcut's reference liquid into its vapour. */
export const GAS_K = Object.freeze({ kept: 5, out: 10 });

/** The share of the gases left out of the reference liquid in the distillate above which the column warns. */
export const GAS_SHARE_LIMIT = 0.5;

/** The share of a component's feed flow kept in the reference liquid at its K-value (infinite dilution): 1 up to
 *  GAS_K.kept, 0 from GAS_K.out on, linear in ln K between. */
export const shareInReferenceLiquid = K => Math.min(1, Math.max(0, Math.log(GAS_K.out / K) / Math.log(GAS_K.out / GAS_K.kept)));

const sum = v => v.reduce((a, b) => a + b, 0);
const fmt = v => +Number(v).toPrecision(6);

/**
 * Underwood's root between alpha_HK and alpha_LK of sum alpha_i z_i / (alpha_i - theta) = 1 - q, by bisection to
 * rounding (the function rises monotonically between two adjacent poles). Components with z_i = 0 do not enter.
 */
export function underwoodTheta(alpha, z, q, aLK, aHK) {
  const f = t => sum(alpha.map((a, i) => (z[i] > 0 ? a * z[i] / (a - t) : 0))) - (1 - q);
  let lo = aHK, hi = aLK;
  for (let k = 0; k < 400; k++) {
    const mid = 0.5 * (lo + hi);
    if (mid <= lo || mid >= hi) break;
    if (f(mid) < 0) lo = mid; else hi = mid;
  }
  // the end of the interval with the smaller residual
  return Math.abs(f(lo)) <= Math.abs(f(hi)) ? lo : hi;
}

/**
 * The shortcut column on numbers alone: relative volatilities `alpha`, feed `F` of composition `z` and liquid
 * fraction `q`, the keys `lk` and `hk` (indices), the recoveries `recoveryLK` (of the light key's feed, into the
 * distillate) and `recoveryHK` (of the heavy key's feed, into the bottoms), and `R` or `refluxOverMinimum`.
 * Names in messages: `names` (optional). Throws BAD_INPUT or NOT_AVAILABLE, saying why (see the file header).
 */
export function fug({ alpha, z, F, q, lk, hk, recoveryLK, recoveryHK, R = null, refluxOverMinimum = null, names = null }) {
  const n = z.length, name = i => names?.[i] ?? `component ${i + 1}`;
  const aLK = alpha[lk], aHK = alpha[hk];
  if (!(aLK > aHK)) throw fail("BAD_INPUT", `Column: the light key (${name(lk)}) must be more volatile than the heavy key (${name(hk)}) at the feed; their relative volatility is ${fmt(aLK / aHK)}.`);
  if (!(recoveryLK > 0 && recoveryLK < 1 && recoveryHK > 0 && recoveryHK < 1)) throw fail("BAD_INPUT", "Column: each key's recovery must be between 0 and 1 (a recovery of 1 needs infinitely many stages).");
  const mid = alpha.map((a, i) => i).filter(i => i !== lk && i !== hk && z[i] > 0 && alpha[i] > aHK && alpha[i] < aLK);
  if (mid.length) {
    throw fail("NOT_AVAILABLE", `Column: ${mid.map(name).join(", ")} ${mid.length > 1 ? "are" : "is"} between the keys in volatility; the shortcut with a component distributed between the keys (Underwood's several roots) is not built. Choose adjacent keys (${name(lk)} and ${name(hk)} are not).`);
  }
  const f = z.map(v => F * v);
  const d = new Array(n).fill(0), b = new Array(n).fill(0);
  d[lk] = recoveryLK * f[lk]; b[lk] = f[lk] - d[lk];
  b[hk] = recoveryHK * f[hk]; d[hk] = f[hk] - b[hk];
  const Nmin = Math.log((d[lk] / b[lk]) * (b[hk] / d[hk])) / Math.log(aLK / aHK);
  if (!(Nmin > 0)) throw fail("BAD_INPUT", `Column: these recoveries do not separate the keys (Fenske's minimum number of stages is ${fmt(Nmin)}): the recoveries of the light key in the distillate and of the heavy key in the bottoms must add up to more than 1.`);
  for (let i = 0; i < n; i++) {
    if (i === lk || i === hk) continue;
    const r = (d[hk] / b[hk]) * (alpha[i] / aHK) ** Nmin;   // d_i / b_i by Fenske
    if (r === Infinity) { d[i] = f[i]; b[i] = 0; } else { d[i] = f[i] * r / (1 + r); b[i] = f[i] / (1 + r); }
  }
  const D = sum(d), B = sum(b);
  const xD = d.map(v => v / D), xB = b.map(v => v / B);
  const theta = underwoodTheta(alpha, z, q, aLK, aHK);
  const Rmin = sum(alpha.map((a, i) => (xD[i] > 0 ? a * xD[i] / (a - theta) : 0))) - 1;
  const Ruse = R ?? refluxOverMinimum * Rmin;
  if (!(Ruse > Rmin)) {
    throw fail("BAD_INPUT", `Column: the reflux ratio ${fmt(Ruse)} is at or below the minimum reflux ratio ${fmt(Rmin)} (Underwood): no number of stages reaches the specified recoveries. Raise the reflux ratio above ${fmt(Rmin)}, or ask for lower recoveries.`,
      { R: Ruse, R_min: Rmin });
  }
  const X = (Ruse - Rmin) / (Ruse + 1);
  const Y = 0.75 * (1 - X ** 0.5668);
  const N = (Y + Nmin) / (1 - Y);
  const NminS = Math.log((z[lk] / z[hk]) * (xB[hk] / xB[lk])) / Math.log(aLK / aHK);
  const NS = NminS * N / Nmin;
  return { D, B, d, b, x_D: xD, x_B: xB, N_min: Nmin, theta, R_min: Rmin, R: Ruse, gilliland_X: X, gilliland_Y: Y, N,
    N_min_stripping: NminS, N_below_feed: NS };
}

/**
 * The boil-up below the feed by constant molar overflow, V' = (R + 1) D - (1 - q) F; refused when it is zero or
 * negative (no column has these specifications: validation/data/columns/E2-negative-boilup.json).
 */
export function boilup({ R, D, F, q }) {
  const V = (R + 1) * D, Vs = V - (1 - q) * F;
  if (!(Vs > 0)) {
    throw fail("BAD_INPUT", `Column: the boil-up below the feed would be ${fmt(Vs)} (the vapour above the feed, ${fmt(V)}, is less than the feed's own vapour, ${fmt((1 - q) * F)}): no column has these specifications. Take a larger distillate or a larger reflux ratio (or a feed with less vapour).`,
      { V, V_below_feed: Vs });
  }
  return { L: R * D, V, L_below_feed: R * D + q * F, V_below_feed: Vs };
}

/** Whole stages from Gilliland's N: { stages (numbered from the top, a total condenser counted), feed_stage }. */
export function wholeStages(N, NS, totalCondenser) {
  const equilibrium = Math.ceil(N - 1e-9);
  const stages = equilibrium + (totalCondenser ? 1 : 0);
  const feed = Math.min(stages - 1, Math.max(2, stages - Math.round(NS) + 1));
  return { equilibrium_stages: equilibrium, stages, feed_stage: feed };
}
