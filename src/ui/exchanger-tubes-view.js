/**
 * An exchanger with calculated tubes on the screen (layer 6; proposal 0031, step B2; src/units/exchanger-tubes.js): the fields, the short tables of the
 * results, and the tables for Excel. Used by the flowsheet's exchanger and heater and by the Heat exchanger workspace. No calculation here.
 */
import { h } from "./dom.js";
import { HEAT_TRANSFER } from "../units/heat-exchange.js";
import { fmtShort } from "./properties-logic.js";

/** Tube sizes with an open source, mm: outside, inside. */
export const TUBE_SIZES = Object.freeze([
  { id: "1in-14", D_o_m: 0.0254, D_i_m: 0.0212, label: "25.4 mm, wall 2.1 mm (1 inch, 14 BWG; NPTEL)" },
  { id: "1in-12", D_o_m: 0.0254, D_i_m: 0.0199, label: "25.4 mm, wall 2.8 mm (1 inch, 12 BWG; D. R. Lewin)" },
]);
const sideOf = U => Object.keys(U.film).find(k => U.film[k]?.tubeSide) ?? null;
/** The dirt of Table 2.3 that a utility starts with. */
export const dirtOf = kind => ({ steam: "steam-clean", water: "river-water" })[kind] ?? "industrial-liquids";
const otherOf = (U, sides) => sides.map(s => s[0]).find(k => k !== sideOf(U));
/** A new U with calculated tubes: only what an open source gives is filled in; the rest is asked for. */
export const newTubesU = ([a, , dirtA = "industrial-liquids"], [b, , dirtB = "industrial-liquids"]) => ({ film: {
  [a]: { tubeSide: { tubes: { D_o_m: TUBE_SIZES[0].D_o_m, D_i_m: TUBE_SIZES[0].D_i_m, per_pass: null, passes: 2 } }, RfId: dirtA },
  [b]: { h: null, RfId: dirtB }, wall: { material: "steel-aisi-1010" } } });
/** The outer surface of the tubes of a U with their length, m². */
export function tubesOuterArea(U, shells = 1) {
  const t = U.film[sideOf(U)].tubeSide.tubes, A = Math.PI * t.D_o_m * t.length_m * t.per_pass * (t.passes ?? 1) * (shells ?? 1);
  return A > 0 ? +A.toPrecision(8) : null;
}
/** The same U with (rating) or without (design) the length of the tubes. */
export function withLength(U, length_m) {
  const k = sideOf(U), s = U.film[k], { length_m: _, ...tubes } = s.tubeSide.tubes;
  return { ...U, film: { ...U.film, [k]: { ...s, tubeSide: { ...s.tubeSide, tubes: { ...tubes, ...(length_m != null ? { length_m } : {}) } } } } };
}

/**
 * The fields. sides: [["cold", "Cold stream"], ["hot", "Hot stream"]]; setU(U): the whole new U; kit: { number(label, value, onValue, key, { unit, placeholder, whole, zero, title }),
 * select(label, options, value, onPick, key), seg(label, choices, value, onPick, key) }; rated: ask for the length; stream: is this side a stream (its pressure drop can
 * be used)? ownFluid: is this side a fluid of the person's own (its properties are needed)? open: a Set of the open folds; id: of the fold.
 */
export function tubeFields({ U, sides, setU, kit, rated, stream = () => true, ownFluid = () => false, open, id }) {
  const k = sideOf(U) ?? sides[0][0], o = otherOf(U, sides), inner = U.film[k], ts = inner.tubeSide, t = ts.tubes, shell = U.film[o] ?? {}, name = key => sides.find(s => s[0] === key)[1], small = key => name(key).toLowerCase();
  const film = patch => setU({ ...U, film: { ...U.film, ...patch } });
  const tubeSide = patch => film({ [k]: { ...inner, tubeSide: { ...ts, ...patch } } }), tubes = patch => tubeSide({ tubes: { ...t, ...patch } });
  const prop = patch => tubeSide({ properties: Object.fromEntries(Object.entries({ ...(ts.properties ?? {}), ...patch }).filter(([, v]) => v != null)) });
  const swap = to => { if (to === k) return; film({ [to]: { tubeSide: { ...ts, properties: null, h_two_phase_W_m2K: null, dP: stream(to) ? ts.dP : null }, RfId: shell.RfId ?? null, Rf: shell.Rf ?? null, h: null, hId: null }, [k]: { tubeSide: null, h: null, RfId: inner.RfId ?? null, Rf: inner.Rf ?? null } }); };
  const size = TUBE_SIZES.find(x => Math.abs(x.D_o_m - t.D_o_m) < 1e-9 && Math.abs(x.D_i_m - t.D_i_m) < 1e-9)?.id ?? "";
  const dirtRows = [["", "None"], ["own", "Your own"], ...HEAT_TRANSFER.fouling.rows.map(r => [r.id, `${r.label} (${r.Rf[1]})`])];
  const dirt = (key, s, label) => [
    kit.select(label, dirtRows, s.Rf != null ? "own" : s.RfId ?? "", v => film({ [key]: { ...s, RfId: v && v !== "own" ? v : null, Rf: v === "own" ? s.Rf ?? 0.0002 : null } }), `dirt-${key}`),
    s.Rf != null ? kit.number("Dirt, your own", s.Rf, v => film({ [key]: { ...s, Rf: v } }), `rf-${key}`, { unit: "m² K/W", zero: true }) : null];
  const w = U.film.wall ?? {}, own = ownFluid(k), foldKey = `${id}-tubes-more`, p = ts.properties ?? {};
  const fluidFields = [
    own ? kit.number("Density", p.rho_kg_m3 ?? null, v => prop({ rho_kg_m3: v }), "rho", { unit: "kg/m³", placeholder: "yours" }) : null,
    kit.number("Viscosity", p.mu_Pa_s == null ? null : +(1000 * p.mu_Pa_s).toPrecision(8), v => prop({ mu_Pa_s: v == null ? null : v / 1000 }), "mu", { unit: "mPa s", placeholder: own ? "yours" : "calculated" }),
    kit.number("Heat conductivity", p.k_W_mK ?? null, v => prop({ k_W_mK: v }), "k", { unit: "W/(m K)", placeholder: own ? "yours" : "calculated" })];
  const more = h("details", { class: "fa-cost-fold", open: open.has(foldKey) }, h("summary", { "data-fk": `fs-fold-${foldKey}` }, "More values of your own"),
    h("div", { class: "fa-cost-foldbody" },
      kit.number("Coefficient where it boils or condenses", ts.h_two_phase_W_m2K ?? null, v => tubeSide({ h_two_phase_W_m2K: v }), "h2", { unit: "W/(m² K)", placeholder: "yours", title: "Used only for that part; CHEPTA calculates the rest" }),
      kit.number("Roughness of the tubes", t.roughness_m == null ? null : +(1000 * t.roughness_m).toPrecision(8), v => tubes({ roughness_m: v == null ? null : v / 1000 }), "eps", { unit: "mm", placeholder: "smooth", zero: true }),
      ...(own ? [] : fluidFields)));
  more.addEventListener("toggle", () => (more.open ? open.add(foldKey) : open.delete(foldKey)));
  return [
    kit.select("In the tubes", sides, k, swap, "side"),
    kit.select("Tubes, outside", [...TUBE_SIZES.map(x => [x.id, x.label]), ["", "Your own"]], size, v => { const x = TUBE_SIZES.find(y => y.id === v); tubes(x ? { D_o_m: x.D_o_m, D_i_m: x.D_i_m } : { D_i_m: +(t.D_i_m - 1e-4).toPrecision(6) }); }, "size"),
    ...(size ? [] : [
      kit.number("Outside diameter", +(1000 * t.D_o_m).toPrecision(8), v => tubes({ D_o_m: v / 1000 }), "do", { unit: "mm", needed: true }),
      kit.number("Inside diameter", +(1000 * t.D_i_m).toPrecision(8), v => tubes({ D_i_m: v / 1000 }), "di", { unit: "mm", needed: true })]),
    kit.number("Tubes in one pass", t.per_pass ?? null, v => tubes({ per_pass: v }), "n", { placeholder: "yours", whole: true, title: "Side by side: they set the velocity. A liquid needs 1 m/s or more (NPTEL)" }),
    kit.number("Passes in one shell", t.passes ?? 1, v => tubes({ passes: v }), "passes", { whole: true, needed: true, title: "1, 2 and 4 are common (NPTEL)" }),
    rated ? kit.number("Length of the tubes", t.length_m ?? null, v => tubes({ length_m: v }), "length", { unit: "m", needed: true }) : null,
    kit.number(`Shell side (${small(o)}): coefficient`, shell.h ?? null, v => film({ [o]: { ...shell, h: v, hId: null } }), "shell", { unit: "W/(m² K)", placeholder: "yours", title: "CHEPTA has no open method for the shell side: ask the supplier" }),
    ...dirt(k, inner, `Dirt in the tubes (${small(k)}), m² K/W`), ...dirt(o, shell, `Dirt in the shell (${small(o)}), m² K/W`),
    kit.select("Metal of the tubes", [...HEAT_TRANSFER.metals.rows.map(m => [m.id, m.label]), ["", "Your own conductivity"]], w.k_W_mK != null ? "" : w.material, v => film({ wall: v ? { material: v, k_W_mK: null } : { material: null, k_W_mK: 16 } }), "metal"),
    w.k_W_mK != null ? kit.number("Conductivity of the metal", w.k_W_mK, v => film({ wall: { material: null, k_W_mK: v } }), "kw", { unit: "W/(m K)", needed: true }) : null,
    ...(own ? fluidFields : []),
    stream(k) ? kit.select("Pressure drop in the tubes", [["given", "Only show it"], ["calculated", "Use it for the stream"]], ts.dP ?? "given", v => tubeSide({ dP: v }), "dp") : null,
    more,
  ];
}
/** Does this U ask that the calculated pressure drop of the side is used (its own field is then not asked for)? */
export const dropUsed = (U, side) => U?.film?.[side]?.tubeSide?.dP === "calculated";

const f3 = v => fmtShort(v, 3), span = ([a, b], f = f3) => (f(a) === f(b) ? f(a) : `${f(a)} to ${f(b)}`);
/** The few numbers first: rows [name, value]. */
export function tubeRows(v, rated) {
  const big = v.resistances.find(x => x.id === v.largest);
  return [
    ["Tubes", `${v.tubes} of ${f3(v.length_m)} m${rated ? "" : " (length found)"}`],
    ["Layout", `${v.passes} pass${v.passes === 1 ? "" : "es"} of ${v.per_pass}${v.shells > 1 ? `, ${v.shells} shells` : ""}`],
    v.dP_kPa ? ["Velocity in the tubes", `${span(v.velocity_m_s)} m/s`] : null,
    v.dP_kPa ? ["Pressure drop in the tubes", `${f3(v.dP_kPa.total)} kPa${v.dP_kPa.used ? "" : ", only shown"}`] : null,
    v.h_W_m2K ? ["Coefficient in the tubes", `${f3(v.h_W_m2K)} W/(m² K)`] : null,
    ["Held back most by", `${big.what.toLowerCase()}, ${fmtShort(100 * big.share, 2)} %`],
  ].filter(Boolean);
}
const table = (cols, rows) => h("table", { class: "fa-table fa-tubes" }, h("thead", {}, h("tr", {}, ...cols.map((c, i) => h("th", { scope: "col", class: i ? "fug-num" : undefined }, c)))), h("tbody", {}, ...rows));
/** The two short tables of the Results, and the explanation folded. open: a Set of the open folds. */
export function tubePanel(v, { rated = false, open = new Set(), id = "" } = {}) {
  const key = `${id}-tubes-how`, area = !rated;
  const fold = h("details", { class: "fa-cost-fold", open: open.has(key) }, h("summary", { "data-fk": `fs-fold-${key}` }, "How this was calculated"),
    h("div", { class: "fa-cost-foldbody" },
      h("p", { class: "fa-in-hint" }, "Zone by zone, on the outer surface of the tubes. Inside: Gnielinski's equation in turbulent flow, the laminar one below Reynolds number 2300 (Lienhard and Lienhard, 6th ed., chapter 7). The shell side is your number."),
      v.Re ? h("p", { class: "fa-in-hint" }, `Reynolds number ${span(v.Re, x => fmtShort(x, 3))}; the fluid meets ${span(v.T_wall_K.map(x => x - 273.15))} °C at the wall.`) : null,
      ...v.notes.map(n => h("p", { class: "fa-in-hint" }, n))));
  fold.addEventListener("toggle", () => (fold.open ? open.add(key) : open.delete(key)));
  return h("div", { class: "fa-tubes-box", "data-fk": "fs-tubes" },
    h("h4", {}, "What holds it back"),
    table(["", "Share"], v.resistances.flatMap(x => [
      h("tr", { class: x.id === v.largest ? "is-largest" : undefined }, h("th", { scope: "row" }, x.what, h("small", {}, x.from)), h("td", { class: "fug-num" }, `${fmtShort(100 * x.share, 2)} %`)),
      h("tr", { class: "fa-tubes-help" }, h("td", { colspan: 2 }, x.help, "."))])),
    h("h4", {}, area ? "If a number is wrong: the area, m²" : "If a number is wrong: U, W/(m² K)"),
    table(["", "Worse", "Better"], v.uncertain.map(x => { const q = area ? x.area_m2 : x.U_W_m2K; return h("tr", {}, h("th", { scope: "row" }, x.what, h("small", {}, `${x.lower}, or ${x.higher}`)), h("td", { class: "fug-num" }, f3(q[0])), h("td", { class: "fug-num" }, f3(q[1]))); })),
    fold);
}

/** The tables for Excel and CSV: { name, title, columns: [{ label, unit }], rows }. title: of the exchanger. */
export function tubeTables(v, title = "Exchanger") {
  const c = (label, unit) => ({ label, unit });
  return [
    { name: "Tubes", title: `${title}: tubes`, columns: [c("Item"), c("Value"), c("Unit")], rows: [
      ["In the tubes", v.fluid, null], ["Outside diameter", 1000 * v.D_o_m, "mm"], ["Inside diameter", 1000 * v.D_i_m, "mm"], ["Tubes in one pass", v.per_pass, null], ["Passes in one shell", v.passes, null], ["Shells", v.shells, null],
      ["Tubes in all, one length each", v.tubes, null], ["Length", v.length_m, "m"], ["Outer surface", v.area_m2, "m²"], ["Coefficient, shell side (given)", v.h_shell_W_m2K, "W/(m² K)"],
      ...(v.dP_kPa ? [["Coefficient in the tubes", v.h_W_m2K, "W/(m² K)"], ["Velocity, least", v.velocity_m_s[0], "m/s"], ["Velocity, most", v.velocity_m_s[1], "m/s"], ["Reynolds number, least", v.Re[0], null], ["Reynolds number, most", v.Re[1], null],
        ["Pressure drop: friction", v.dP_kPa.friction, "kPa"], ["Pressure drop: turns", v.dP_kPa.returns, "kPa"], ["Pressure drop, used for the stream?", v.dP_kPa.used ? "yes" : "no, only shown", null]] : []),
      ...(v.h_two_phase_W_m2K ? [["Your coefficient where it boils or condenses", v.h_two_phase_W_m2K, "W/(m² K)"]] : [])] },
    { name: "Resistances", title: `${title}: what holds it back`, columns: [c("Resistance"), c("Share", "%"), c("Resistance", "m² K/W"), c("Its part of the area", "m²"), c("From"), c("What would help")], rows: v.resistances.map(x => [x.what, 100 * x.share, x.R_m2K_W, x.area_m2, x.from, x.help]) },
    { name: "Uncertainty", title: `${title}: if a number is wrong`, columns: [c("Number"), c("Worse"), c("Area", "m²"), c("U", "W/(m² K)"), c("Better"), c("Area", "m²"), c("U", "W/(m² K)")], rows: v.uncertain.map(x => [x.what, x.lower, x.area_m2[0], x.U_W_m2K[0], x.higher, x.area_m2[1], x.U_W_m2K[1]]) },
    { name: "Tube zones", title: `${title}: along the tubes`, columns: [c("Heat", "kW"), c("Fluid", "°C"), c("At the wall", "°C"), c("Coefficient", "W/(m² K)"), c("U", "W/(m² K)"), c("Reynolds number"), c("Velocity", "m/s"), c("Length", "m"), c("Flow")],
      rows: v.zones.map(z => [z.kW, z.T_K - 273.15, z.T_wall_K == null ? null : z.T_wall_K - 273.15, z.h_W_m2K, z.U_W_m2K, z.Re, z.velocity_m_s, z.length_m, z.regime]) },
  ];
}
