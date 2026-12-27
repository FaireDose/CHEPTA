/**
 * The second opinion beside a price: the formulas of Turton's textbook, as open papers print them (docs/COST_METHOD.md, section 17;
 * validation/data/cost/published-formulas.json and textbook-formulas.json name each paper and page; the book itself was not opened).
 * "Textbook, not a price": it never enters a total. Given only where the kind is in the book and the size inside the printed limits.
 */
import DATA from "../data/cost.json" with { type: "json" };
import { defaultDiameter } from "./steel.js";

const BOOK = DATA.textbook.formulas;
const LONG = { "carbon steel": "carbon steel", stainless: "stainless steel", "carbon steel, stainless tubes": "carbon steel shell, stainless tubes" };
export const n0 = x => Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : String(+Number(x).toPrecision(3));

export const indexRatio = (series, year) => DATA.index[series].annual_mean[DATA.year] / DATA.index[series].annual_mean[year];
/** log10 C = K1 + K2 log10 S + K3 (log10 S)^2, dollars of 2001, moved to 2025 with the index of the kind. */
export const logForm = (K, size, series) => { const x = Math.log10(size); return 10 ** (K[0] + K[1] * x + K[2] * x * x) * indexRatio(series, DATA.textbook.year); };

/** The pressure factor of a vessel (Cloete 2020, Equation 8): bar above atmosphere, diameter in m. */
const vesselFactor = (bar, d) => Math.max(1, ((bar + 1) * d / (2 * (850 - 0.6 * (bar + 1))) + 0.00315) / 0.0063);
export function vesselFormula(m3, material, bar, d = defaultDiameter(m3)) {
  return logForm(BOOK.vessel.K, m3, "WPU1072") * BOOK.vessel.material_factor[LONG[material]] * vesselFactor(bar, d);
}
export function pumpFormula(kW, material, bar) {
  const x = Math.log10(bar), fp = bar <= 10 ? 1 : 10 ** (-0.3935 + 0.3957 * x - 0.00226 * x * x);
  return logForm(BOOK.pump.K, kW, "WPU114") * BOOK.pump.material_factor[LONG[material]] * fp;
}
export const tankFormula = (m3, material) => logForm(BOOK.tank.K, m3, "WPU1072") * BOOK.tank.material_factor[LONG[material]];

const no = reason => ({ price_each: null, reason });

/** { price_each, what, source_ids } or { price_each: null, reason }. `shells`: into how many shells CHEPTA's own rule splits the exchanger. */
export function textbookPrice(machine, shells = 1) {
  const s = machine.size ?? {}, m = LONG[machine.material], bar = Math.max(machine.pressure_bar ?? 0, 0);
  const has = (...names) => names.every(n => Number.isFinite(s[n]) && s[n] > 0);
  const give = (name, size, make, limitText) => {
    const f = BOOK[name], [lo, hi] = f.range, unit = f.unit === "m3" ? "m³" : f.unit === "m2" ? "m²" : f.unit === "m3/s" ? "m³/s" : f.unit;
    if ((lo != null && size < lo) || (hi != null && size > hi)) return no(`outside the textbook's own size (${limitText}: ${n0(size)} ${unit}, the formula holds ${hi == null ? `from ${n0(lo)}` : `${n0(lo)} to ${n0(hi)}`} ${unit})`);
    if (f.pressure_barg && bar > f.pressure_barg[1]) return no(`outside the textbook's own pressure (to ${f.pressure_barg[1]} bar)`);
    return { price_each: make(f), what: `Turton's textbook formula for ${limitText}, moved with the price index "${DATA.index[f.index].title}"`, index: f.index, source_ids: [f.source_id, ...(f.material_source_ids[m] ? [f.material_source_ids[m]] : [])], ...(hi == null ? { note: "no upper size limit is printed" } : {}) };
  };
  const factor = f => f.material_factor[m];
  switch (machine.kind) {
    case "pump":
      if (!has("shaft_kW")) return no("the textbook needs the shaft power");
      if (!factor(BOOK.pump)) return no("no factor for this material");
      return give("pump", s.shaft_kW, () => pumpFormula(s.shaft_kW, machine.material, bar), "pumps, shaft power, without motor");
    case "heat exchanger": case "condenser": {
      if (machine.vacuum) return no("the textbook formula has no shell for a vacuum");
      if (!has("area_m2")) return no("the textbook needs the area");
      if (!factor(BOOK.exchanger)) return no("no factor for this material");
      const p = Math.max(bar, s.p_shell_bar ?? 0, s.p_tube_bar ?? 0), x = Math.log10(p);
      if (p > BOOK.exchanger.pressure_barg[1]) return no(`outside the textbook's own pressure (to ${BOOK.exchanger.pressure_barg[1]} bar)`);
      const fp = p < 5 ? 1 : 10 ** (0.03881 - 0.11272 * x + 0.08183 * x * x);
      return give("exchanger", s.area_m2 / shells, f => shells * logForm(f.K, s.area_m2 / shells, "WPU1075") * factor(f) * fp, "shell-and-tube exchangers, area of one shell");
    }
    case "drum": case "reactor vessel":
      if (machine.vacuum) return no("the textbook formula has no wall for a vacuum in the open papers");
      if (!has("volume_m3")) return no("the textbook needs the volume");
      if (!factor(BOOK.vessel)) return no("no factor for this material");
      return give("vessel", s.volume_m3, () => vesselFormula(s.volume_m3, machine.material, bar, s.diameter_m), "pressure vessels");
    case "tray column": {
      if (machine.vacuum) return no("the textbook formula has no wall for a vacuum in the open papers");
      if (!has("diameter_m", "height_m", "trays")) return no("the textbook needs the diameter, the height and the number of trays");
      if (machine.material !== "carbon steel") return no("the textbook's factor for trays of another steel stands in no paper with an open licence");
      const area = Math.PI / 4 * s.diameter_m ** 2;
      return give("vessel", area * s.height_m, () => vesselFormula(area * s.height_m, machine.material, bar, s.diameter_m) + s.trays * logForm(BOOK.trays.K, area, "WPU1072"), "a vessel with sieve trays");
    }
    case "compressor":
      if (/^(plant )?air$/i.test(String(s.gas ?? machine.gas ?? "").trim())) return no("the textbook formula is for process compressors, not for packaged air compressors");
      if (!has("shaft_kW")) return no("the textbook needs the shaft power");
      return give("compressor", s.shaft_kW * BOOK.compressor.fluid_over_shaft, f => logForm(f.K, s.shaft_kW * f.fluid_over_shaft, "WPU114"), "compressors, fluid power, without motor");
    case "blower":
      if (!has("flow_m3_h")) return no("the textbook needs the flow");
      return give("fan", s.flow_m3_h / 3600, f => logForm(f.K, s.flow_m3_h / 3600, "WPU114"), "centrifugal fans");
    case "fired heater":
      if (s.tubes !== "plain") return no("the open papers print the textbook heater only for its base case, plain tubes");
      if (!has("duty_kW")) return no("the textbook needs the heat duty");
      return give("fired heater", s.duty_kW, f => logForm(f.K, s.duty_kW, "WPU114"), "process heaters");
    case "storage tank":
      if (!has("volume_m3")) return no("the textbook needs the volume");
      if (!factor(BOOK.tank)) return no("no factor for this material");
      if (bar > 0.07 || machine.vacuum) return no("the textbook tank holds no pressure and no vacuum");
      return give("tank", s.volume_m3, () => tankFormula(s.volume_m3, machine.material), "tanks with a fixed roof");
    case "stirred tank":
      if (!has("volume_m3")) return no("the textbook needs the volume");
      if (!factor(BOOK["agitated vessel"])) return no("no factor for this material");
      return give("agitated vessel", s.volume_m3, f => logForm(f.K, s.volume_m3, "WPU1072") * factor(f), "jacketed vessels with agitator");
    case "kettle reboiler": return no("the open papers print no size limits for the textbook kettle");
    default: return no("this kind of machine has no formula of the textbook in the repository");
  }
}
