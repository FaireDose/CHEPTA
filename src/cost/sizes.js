/**
 * The sizing rules of the machine list, as plain calculations (no flowsheet): the rules of the five published plants
 * (docs/decisions/2026-12-25-11-five-plants-equipment.md, section 5, accepted by the maintainer 2026-12-25;
 * validation/python/five_plants.py), written again in JavaScript. src/cost/machines.js reads the solved blocks and calls
 * them. No value here is new unless ASSUMPTIONS says "own choice of this list".
 *
 * Exchanger: A = Q / (U ΔT), counter-current mean temperature difference of the end temperatures; 1/U = Σ (1/h + Rf)
 * from the films of Lienhard and Lienhard, A Heat Transfer Textbook, 6th ed. (2024), Tables 1.1 and 2.3
 * (src/data/heat-transfer.json), liquids moved to 1 m/s with velocity^0.8, gas moved with density at the same ρu².
 * Units: K, kPa, kW, m, m², m³, W/(m² K).
 */
import { fail } from "../util/errors.js";
import { filmH, foulingRf, serviceU } from "../units/heat-exchange.js";
import { steamSat } from "../thermo/iapws/steam.js";
import { reference } from "./words.js";

const FIVE = ["as in the five published plants", "decision 2026-12-25-11, section 5"], RULES = "validation/python/five_plants.py";
const MARGIN = ["a common rule of thumb, no code rule", "decision 2026-12-26-06"];
/** source: where the value comes from, in words a person reads; reference: the project's record of it. */
const a = (value, unit, text, [source, ref]) => Object.freeze({ value, unit, text, source, reference: ref });
/** The plant-wide assumptions: every one can be changed for the plant (options.assumptions) or for one machine (assume). */
export const ASSUMPTIONS = Object.freeze({
  cooling_water_K: a([293.15, 303.15], "K", "cooling water in and out", FIVE),
  chilled_water_K: a([278.15, 288.15], "K", "chilled water in and out, where cooling water is not cold enough", [FIVE[0], `${FIVE[1]}; ${RULES}`]),
  brine_K: a([263.15, 273.15], "K", "brine in and out, where chilled water is not cold enough", ["as in the ethylene glycol plant, one of the five published plants", "decision 2026-12-25-11, exchanger E-101"]),
  min_approach_K: a(10, "K", "least difference between the cooled stream's outlet and the coolant's inlet, and between a steam level and the process", ["CHEPTA's own choice: the smallest one used with cooling water in the five published plants", "decision 2026-12-25-11"]),
  steam_levels_K: a([], "K", "condensing temperatures of the steam the plant has", FIVE),
  steam_approach_K: a(25, "K", "heating steam above the hottest process temperature", FIVE),
  stainless_tubes_above_K: a(773.15, "K", "above it a fired heater gets stainless tubes, and a heat-resistant material is proposed", ["the five published plants take alloy tubes above 500 °C", "decision 2026-12-25-11, section 2, row 5"]),
  design_fraction: a(0.8, "", "share of the flooding velocity on the tray that needs the largest area", FIVE),
  tray_spacing_m: a(0.6, "m", "tray spacing", FIVE),
  tray_efficiency: a(0.65, "", "real trays = equilibrium stages / this", FIVE),
  column_ends_m: a(4, "m", "empty height at the two ends of a column", FIVE),
  reflux_min: a(5, "min", "liquid in a reflux or feed drum, which is half full", FIVE),
  drum_min: a(2, "min", "liquid in a vapour-liquid drum", ["the usual time where the volume of the liquid pool is not known", "src/sizing/sizing.js"]),
  drum_fraction: a(0.85, "", "share of the permitted vapour velocity in a drum", ["a usual safety factor", "src/sizing/sizing.js"]),
  settler_min: a(10, "min", "hold-up of an extraction settler or of a column's decanter", FIVE),
  vessel_LD: a(3, "", "length of a vessel's cylinder over its diameter, with rounded ends", ["the shape the prices of vessels take", "COST_METHOD.md, section 9"]),
  reflux_pump_bar: a(4, "bar", "pressure rise of a reflux pump", FIVE),
  pump_spares: a(1, "", "spare units for each pump", FIVE),
  motor_efficiency: a(0.95, "", "efficiency of a motor", [FIVE[0], RULES]),
  tank_fill: a(0.8, "", "share of a stirred tank that is filled", [FIVE[0], "COST_METHOD.md, section 22; decision 2026-12-25-11"]),
  mixer_kW_m3: a(null, "kW/m³", "power into the liquid of a stirred tank", ["the values behind the prices of tanks with mixers", "validation/data/cost/mixing-tank-prices.json: 0.1 for blending, 0.2 for solids in suspension"]),
  reactor_shell_m: a(4.8, "m", "largest shell of a reactor with many tubes: 9,600 tubes of 38.1 mm", ["the width of the reactors behind the prices", "decision 2026-12-26-01"]),
  tube_wall_m: a(0.002, "m", "wall of a reactor tube", [FIVE[0], RULES]),
  pressure_margin_share: a(0.1, "", "share of the operating pressure (above atmosphere) added for the design pressure", MARGIN),
  pressure_margin_bar: a(1.7, "bar", "least pressure added to the operating pressure for the design pressure (25 psi)", MARGIN),
});
/** The source of an assumption for a sentence, with its reference marked for splitReferences. */
export const cite = key => `${ASSUMPTIONS[key].source}${reference(ASSUMPTIONS[key].reference)}`;
/** What can be given for one machine only: there is no default, so without it the machine may be missing. */
export const MACHINE_ONLY = Object.freeze(["U_W_m2K", "coolant_K", "steam_K", "residence_s", "packed_height_m", "driver", "usual_space_velocity_1_h"]);

/** Design pressure from the highest operating pressure, both bar above atmosphere. Not for a vacuum and not for a tank that is open to the air. */
export const designPressure = (operating_bar, get) => operating_bar + Math.max(get("pressure_margin_share") * operating_bar, get("pressure_margin_bar"));
/** A tank up to this pressure (about 1 psi above atmosphere) breathes through a vent and gets no margin: the limit of the price rules for tanks. */
export const OPEN_TANK_BAR = 0.07;

export const VOLUME_FLOW_NORMAL = 8.314462618 * 273.15 / 101.325;   // m³ (0 °C, 1 atm) per kmol
/** Methanol synthesis: gas (0 °C, 1 atm) per hour and volume of tubes, the Lurgi design (decision 2026-12-25-16). */
export const USUAL_METHANOL_1_H = 8771;
/** "Far from the usual size": more than this factor (own choice of this list; the paper's methanol reactors: 15). */
export const FAR = 3;
export const TC_WATER = 647.096;   // K, IAPWS: above it no steam condenses

// ---------------------------------------------------------------- exchangers

const at1 = (id, u) => filmH(id).h_W_m2K * (1 / u) ** 0.8;
const rf = id => foulingRf(id, "mid").Rf_m2K_W;
const SIDES = {
  "condensing organic": [filmH("cond-benzene").h_W_m2K, rf("industrial-liquids")], "condensing steam": [filmH("cond-steam").h_W_m2K, rf("steam-clean")],
  "boiling": [filmH("boil-kettle").h_W_m2K, rf("industrial-liquids")], "water": [at1("forced-water-tube", 10), rf("river-water")],
  "organic liquid": [at1("forced-organic-tube", 3), rf("industrial-liquids")],
};
/** Steam to light organics that boil: 100 to 200 Btu/(h ft² °F), geometric mean (Lewin, lecture 7, slide 34). */
export const U_BOIL_ORGANIC = Math.sqrt(100 * 200) * 5.678263;
/** Steam condensers with cooling water, low end (Lienhard and Lienhard, Table 2.2); also steam that boils water. */
export const U_STEAM_WATER = serviceU("steam-condensers").U_W_m2K;
/** Hydrogen-rich gas that partly condenses against cooling water: printed in the methanol paper, Table S14, HE7. */
export const U_HYDROGEN = 300;

/**
 * Gas film from the gas's own properties, W/(m² K) (decision 2026-12-26-09, rule A): Gnielinski's equation with the smooth-tube friction factor, Lienhard and
 * Lienhard, eqs. (7.41) and (7.42), in a 20 mm tube at ρu² = 120 Pa, the flow the table's gas film has (air at 10 m/s). For hydrogen-rich gas under pressure only:
 * 9 of 12 exchangers came out inside a factor of 2, one fewer than the goal, so a size made with it is "rough". rho kg/m³, mu Pa s, k W/(m K), cp J/(kg K).
 */
export function hydrogenFilm({ rho, mu, k, cp }) {
  const D = 0.020, Re = Math.sqrt(1.2 * 10 ** 2 * rho) * D / mu, Pr = mu * cp / k, f = (1.82 * Math.log10(Re) - 1.64) ** -2;
  return f / 8 * (Re - 1000) * Pr / (1 + 12.7 * Math.sqrt(f / 8) * (Pr ** (2 / 3) - 1)) * k / D;
}
/** Where hydrogenFilm is used: mole share of hydrogen and pressure (absolute) from which on. */
export const HYDROGEN_RICH = Object.freeze({ share: 0.5, P_kPa: 1000 });

/** A side: a name of SIDES, or { gas: density in kg/m³ }, with `film` (W/(m² K)) where the gas has a film of its own. */
const resistance = side => {
  if (typeof side === "object" && side.film > 0) return 1 / side.film + rf("stable-gases");
  if (typeof side === "object") return 1 / (filmH("forced-gas-tube").h_W_m2K * Math.sqrt(side.gas / 1.2) ** 0.8) + rf("stable-gases");
  if (!SIDES[side]) throw fail("BAD_INPUT", `Unknown side of an exchanger "${side}". Known: ${Object.keys(SIDES).join(", ")}, or { gas: density }.`);
  return 1 / SIDES[side][0] + SIDES[side][1];
};
export const overall = (one, two) => 1 / (resistance(one) + resistance(two));
const sideText = s => (typeof s === "object" ? (s.film > 0 ? `hydrogen-rich gas (${sig(s.film)} W/(m² K), from its own properties)` : `gas of ${sig(s.gas)} kg/m³`) : s);

/** Counter-current logarithmic mean temperature difference; null where the temperatures cross. */
export function lmtd(hotIn, hotOut, coldIn, coldOut) {
  const x = hotIn - coldOut, y = hotOut - coldIn;
  if (!(x > 0 && y > 0)) return null;
  return Math.abs(x - y) < 1e-9 * x ? x : (x - y) / Math.log(x / y);
}
export const sig = (x, n = 3) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : String(+Number(x).toPrecision(n)));
export const degC = T => `${+(T - 273.15).toFixed(1)} °C`;

/** The U of a pair of sides, as in the five plants, with its words. `water`: the coolant is ordinary cooling water. */
export function pairU(hot, cold, { coolingWater = false, hydrogen = false } = {}) {
  if (coolingWater && hydrogen) return { U: U_HYDROGEN, how: "hydrogen-rich gas that partly condenses, as printed for this service in the methanol paper (Table S14)" };
  if (coolingWater && hot === "condensing steam") return { U: U_STEAM_WATER, how: "low end for steam condensers, Lienhard and Lienhard, Table 2.2" };
  if (hot === "condensing steam" && cold === "boiling organic") return { U: U_BOIL_ORGANIC, how: "middle of 100 to 200 Btu/(h ft² °F) for steam to light organics, Lewin, lecture 7" };
  if (hot === "condensing steam" && cold === "boiling water") return { U: U_STEAM_WATER, how: "steam that boils water, as in the waste water column of the five published plants" };
  const c = String(cold).startsWith("boiling") ? "boiling" : cold;
  return { U: overall(hot, c), ownFilm: [hot, c].some(s => s.film > 0), how: `films and fouling of ${sideText(hot)} and ${sideText(c)}, Lienhard and Lienhard, Tables 1.1 and 2.3` };
}

/**
 * An exchanger with a utility: { duty_kW (+ heats the process, - cools it), T_in_K, T_out_K, side, hydrogen } and
 * get(key), the assumptions. Chooses cooling water, chilled water or brine, or the steam. → { area_m2, U, dT_K,
 * P_utility_kPa (null: not known), assumptions } or { fired: true } where no steam is hot enough.
 */
export function utilityExchanger({ duty_kW, T_in_K, T_out_K, side, hydrogen = false }, get) {
  const Q = Math.abs(duty_kW), near = get("min_approach_K") - 1e-6;
  let dT, u, P = null, what;
  if (duty_kW > 0) {
    const hottest = Math.max(T_in_K, T_out_K);
    let steam = get("steam_K"), why = "given by you";
    if (steam == null) {
      const level = [...get("steam_levels_K")].sort((x, y) => x - y).find(T => T - hottest >= near);
      steam = level ?? hottest + get("steam_approach_K");
      why = level != null ? "the lowest steam level of the plant that is hot enough" : `${sig(get("steam_approach_K"))} K above the process, ${cite("steam_approach_K")}`;
      if (steam >= TC_WATER) return { fired: true, hottest };
    }
    dT = lmtd(steam, steam, T_in_K, T_out_K);
    if (dT == null) throw fail("BAD_INPUT", `the process would be heated by condensing steam at ${degC(steam)}, which is not hotter than the process (${degC(hottest)}): give hotter steam.`);
    u = pairU("condensing steam", side);
    if (steam < TC_WATER) P = steamSat({ T_K: steam }).P_kPa;
    what = `heated by condensing steam at ${degC(steam)} (${why})`;
  } else {
    const own = get("coolant_K");
    const choice = own ? [["your coolant", own]] : [["cooling water", get("cooling_water_K")], ["chilled water", get("chilled_water_K")], ["brine", get("brine_K")]];
    const found = choice.find(([, [i, o]]) => (own || T_out_K - i >= near) && lmtd(T_in_K, T_out_K, i, o) != null);
    if (!found) throw fail("BAD_INPUT", own ? `the process is cooled by your coolant, ${degC(own[0])} to ${degC(own[1])}, which is not colder than the process (${degC(T_in_K)} to ${degC(T_out_K)}).`
      : `the process is cooled by water or brine where that is possible, but no coolant of the list is cold enough for ${degC(T_out_K)}: give the refrigerant's temperatures in and out.`);
    const [name, [i, o]] = found;
    dT = lmtd(T_in_K, T_out_K, i, o);
    u = pairU(side, "water", { coolingWater: name === "cooling water", hydrogen });
    what = `cooled by ${name}, ${degC(i)} to ${degC(o)} (${own ? "given by you" : cite({ "cooling water": "cooling_water_K", "chilled water": "chilled_water_K", "brine": "brine_K" }[name])})`;
  }
  const mine = get("U_W_m2K");
  if (mine != null) u = { U: mine, how: "given by you" };
  return { area_m2: 1000 * Q / u.U / dT, U: u.U, dT_K: dT, P_utility_kPa: P, ownFilm: u.ownFilm === true, assumptions: [
    `Area = ${sig(Q)} kW / (U × ΔT), U = ${sig(u.U)} W/(m² K) (${u.how}), ΔT = ${sig(dT)} K between the end temperatures.`,
    `The process, ${degC(T_in_K)} to ${degC(T_out_K)}, is ${what}.`] };
}

/** An exchanger between two process sides { T_in_K, T_out_K, side }; dT_K given: used instead of the end temperatures. */
export function processExchanger({ duty_kW, hot, cold, dT_K = null }, get) {
  const dT = dT_K ?? lmtd(hot.T_in_K, hot.T_out_K, cold.T_in_K, cold.T_out_K);
  if (dT == null) throw fail("BAD_INPUT", `the temperatures cross: hot ${degC(hot.T_in_K)} to ${degC(hot.T_out_K)}, cold ${degC(cold.T_in_K)} to ${degC(cold.T_out_K)}; give the area.`);
  const mine = get("U_W_m2K"), u = mine != null ? { U: mine, how: "given by you" } : pairU(hot.side, cold.side);
  return { area_m2: 1000 * duty_kW / u.U / dT, U: u.U, dT_K: dT, ownFilm: u.ownFilm === true, assumptions: [
    `Area = ${sig(duty_kW)} kW / (U × ΔT), U = ${sig(u.U)} W/(m² K) (${u.how}), ΔT = ${sig(dT)} K (${dT_K != null ? "the block's own mean difference, by zones" : "between the end temperatures"}).`] };
}

// ---------------------------------------------------------------- vessels, columns, tanks, reactors

/** Diameter and cylinder length of a vessel with two 2:1 rounded ends: V = (π/4) D² L + (π/12) D³, L = ratio × D. */
export function vesselShape(volume_m3, ratio) {
  const D = Math.cbrt(volume_m3 / (Math.PI / 4 * ratio + Math.PI / 12));
  return { volume_m3, diameter_m: D, length_m: ratio * D };
}
/** A drum that holds `minutes` of liquid, half full. */
export const halfFull = (m3_h, minutes) => m3_h / 60 * minutes * 2;

/** Real trays, height and shells of a tray column: `ends` of the stages are the condenser and the reboiler. */
export function trayStack({ stages, ends, shells = 1 }, get) {
  const all = Math.ceil((stages - ends) / get("tray_efficiency") - 1e-9), trays = Math.ceil(all / shells);
  return { all, trays, height_m: trays * get("tray_spacing_m") + get("column_ends_m") };
}

/** The motor of a stirred tank: the liquid's power, 10 % (at least 0.3 kW) for the gland, 20 % drive loss (IS 9522:1980). */
export const mixerMotor = liquid_kW => (liquid_kW + Math.max(0.3, 0.1 * liquid_kW)) / 0.8;
export function stirredTank(filled_m3, kW_m3, get) {
  return { volume_m3: filled_m3 / get("tank_fill"), mixer_kW: mixerMotor(filled_m3 * kW_m3) };
}

/** A reactor of `tubes` tubes (inside D_m, length L_m): shells no wider than the priced one (9,600 tubes of 38.1 mm in 4.8 m). */
export function tubeReactor({ tubes, D_m, L_m }, get) {
  const area = Math.PI * D_m * L_m, volume = Math.PI / 4 * D_m ** 2 * L_m;
  if (tubes === 1) return { shells: 1, each: 1, size: { area_m2: area, shell_diameter_m: D_m, volume_m3: volume } };
  const od = D_m + 2 * get("tube_wall_m"), pitch = 9600 * (0.0381 / od) ** 2 / 4.8 ** 2;   // tubes per (m of shell)²
  const shells = Math.ceil(tubes / (pitch * get("reactor_shell_m") ** 2) - 1e-9), each = tubes / shells;
  return { shells, each, size: { area_m2: area * each, shell_diameter_m: Math.sqrt(each / pitch), volume_m3: volume * each } };
}
