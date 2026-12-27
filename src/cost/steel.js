/**
 * Walls, weights and the built-up price of a shell-and-tube exchanger (docs/COST_METHOD.md, sections 9, 10, 22 and 26). The same equations
 * as in validation/python/ (price_test.py, exchanger_built_up.py, vessels_by_weight.py, tanks_with_mixers.py, condensers_kettles.py), which name the pages.
 * Sources, all free to read:
 *  - wall under inside pressure: UG-27(c)(1), UG-32 and Appendix 1-2 of the ASME code as printed in NRC ML040150682, PDF pages 178-179;
 *    stress of SA-516 grade 70, the same, PDF page 399; corrosion allowance 1/16 in, 46 CFR 54.01-35;
 *  - wall under vacuum: D. F. Windenburg, C. Trilling, US Experimental Model Basin, report 385 (1934), formula 10;
 *  - parts of an exchanger: A. C. Caputo, P. M. Pelagagge, P. Salini, Applied Thermal Engineering 94 (2016) 513-533, author copy, Eq. 21-28;
 *  - hours: Foster Wheeler in Lockheed's report to the US Department of Energy, 1978 (OSTI 6944727), Tables H-3, H-10 and H-17.
 * Pressures are bar above atmosphere, lengths m, weights kg, prices USD of 2025. Internal to src/cost/.
 */
import DATA from "../data/cost.json" with { type: "json" };

const S = DATA.steel, X = DATA.rules.exchanger;
const ATM_MPa = 0.101325;

/** Wall of a cylinder, m (p in MPa, d the inside diameter): the thin-wall formula, above its limits the thick one. */
function wall(p, d, e) {
  const r = d / 2, s = S.stress_MPa;
  if (p <= 0.385 * s * e) {
    const t = p * r / (s * e - 0.6 * p);
    if (t <= r / 2) return t;
  }
  return r * (Math.sqrt((s * e + p) / (s * e - p)) - 1);
}
const headWall = (p, d, e) => p * d / (2 * S.stress_MPa * e - 0.2 * p);
/** Surface of a 2:1 ellipsoidal end. */
function headArea(d) {
  const a = d / 2, e = Math.sqrt(3) / 2;
  return Math.PI * a * a * (1 + (1 - e * e) / e * Math.atanh(e));
}
/** Diameter of a vessel three diameters long, with its two ends. */
export const defaultDiameter = m3 => Math.cbrt(m3 / (3 * Math.PI / 4 + Math.PI / 12));

/** A vessel with two rounded ends: { kg, d, length, wall_mm }. Without a diameter it is three diameters long; without a length the length follows from the volume. */
export function vesselWeight({ m3, d, length, bar = 10, stainless = false }) {
  if (d == null) { d = defaultDiameter(m3); length = 3 * d; }
  else if (length == null) length = (m3 - Math.PI / 12 * d ** 3) / (Math.PI / 4 * d * d);
  const e = bar <= 50 ? 0.85 : 1, c = stainless ? 0 : S.corrosion_m;
  const t = Math.max(wall(bar / 10, d, e) + c, S.least_wall_m), u = Math.max(headWall(bar / 10, d, e) + c, S.least_wall_m);
  const kg = (Math.PI * (d + t) * t * length + 2 * headArea(d + u) * u) * (stainless ? S.density_stainless : S.density) * S.nozzles;
  return { kg, d, length, wall_mm: 1000 * t };
}

/** The plate of a jacket on 80 % of the cylinder and on the bottom, kg (section 22). */
const jacketWeight = (d, h) => { const T = DATA.rules["stirred tank"]; return T.jacket_m * (Math.PI * d * 0.8 * h + Math.PI / 4 * d * d) * S.density_stainless * S.nozzles; };
/** A stainless tank below 45 m³ (section 22): a vessel with rounded ends and the wall for 10 bar, three diameters long when no shape is given. */
export function smallTankWeight({ m3, d, h, jacket = false }) {
  const w = vesselWeight({ m3, d, length: h, bar: DATA.rules["stirred tank"].small.wall_bar, stainless: true });
  return { ...w, kg: w.kg + (jacket ? jacketWeight(w.d, w.length) : 0) };
}

/** A large upright stainless tank full of water, flat bottom, cone roof, no pressure (section 22). As high as wide when no shape is given. */
export function tankWeight({ m3, d, h, jacket = false }) {
  const T = DATA.rules["stirred tank"], steps = 200;
  if (d == null) d = h == null ? Math.cbrt(4 * m3 / Math.PI) : Math.sqrt(4 * m3 / (Math.PI * h));
  if (h == null) h = 4 * m3 / (Math.PI * d * d);
  const at = depth => Math.max(T.floor_m, wall(1000 * 9.80665 * depth / 1e6, d, 0.85));
  let steel = 0;
  for (let i = 0; i < steps; i++) { const t = at((i + 0.5) * h / steps); steel += Math.PI * (d + t) * t * h / steps; }
  steel += Math.PI / 4 * d * d * (at(h) + T.roof_m);
  return { kg: steel * S.density_stainless * S.nozzles + (jacket ? jacketWeight(d, h) : 0), d, h };
}

/** Least wall of a cylinder under full vacuum, m, with stiffening every `length` m (by bisection). */
function vacuumWall(d, length) {
  const v = X["vacuum condenser"];
  let lo = 1e-5, hi = 0.1;
  for (let i = 0; i < 80; i++) {
    const x = (lo + hi) / 2, room = length / d - 0.45 * Math.sqrt(x);
    if (room <= 0 || 2.6 * v.modulus_MPa * x ** 2.5 / room > v.safety * ATM_MPa) hi = x; else lo = x;
  }
  return hi * d;
}

/** How much dearer the wall for a vacuum makes the shell of a wide column (section 29): wall with a ring every 3 m over the wall for 3.45 bar. */
export function vacuumColumnFactor(d) {
  const { ring_m, wall_bar } = DATA.rules["tray column"].vacuum, p = wall_bar / 10;
  return (vacuumWall(d, ring_m) + S.corrosion_m) / (p * d / 2 / (S.stress_MPa * 0.85 - 0.6 * p) + S.corrosion_m);
}

/**
 * The built-up price of `shells` equal exchangers: { price, kg (all shells), tubes, shell_d, hours }.
 * body: "carbon" or "stainless"; tube: customs code of the tubes, 730431 carbon steel, 730640 stainless.
 * vacuum: the shell also holds a full vacuum, stiffened by the baffles. kettle: a shell twice as wide as the bundle with one rounded end (section 26;
 * validation/python/condensers_kettles.py). Both change only the wall and the weight of the shell.
 */
export function buildExchanger({ area_m2, tube_bar, shell_bar = tube_bar, body = "carbon", tube = "730640", od = X.tube.od, tw = X.tube.wall, tubes, length = X.tube.length, shells = 1, vacuum = false, kettle = false }) {
  const area = area_m2 / shells, p = tube_bar / 10, ps = shell_bar / 10, top = Math.max(p, ps), usd = X.USD_per_kg, h = X.hours;
  tw = Math.max(tw, p * od / 2 / (S.stress_MPa + 0.4 * p));
  const n = tubes ?? area / (Math.PI * od * length);
  length = area / (Math.PI * od * n);
  const d = Math.sqrt(n * Math.sqrt(3) / 2 * (X.tube.pitch * od) ** 2 * 4 / Math.PI) / 0.95;
  const carbon = body === "carbon", rho = carbon ? S.density : S.density_stainless, c = carbon ? S.corrosion_m : 0, e = top <= 5 ? 0.85 : 1;
  const thick = q => Math.max(wall(q, d, e) + c, S.least_wall_m), tc = thick(p), ds = kettle ? d * X.kettle_shell_over_bundle : d;
  let ts = Math.max(wall(ps, ds, e) + c, S.least_wall_m);
  if (vacuum) ts = Math.max(ts, vacuumWall(ds, kettle ? length : 0.6 * d) + c);
  const sheet = Math.max(0.5 * d * Math.sqrt(top / S.stress_MPa), 0.025), dia = 1.2 * d, disc = Math.PI / 4 * dia ** 2, bore = Math.PI / 4 * d * d;
  const k = Math.acos(0.5), cut = d * d * (Math.PI / 4 * (1 - k / Math.PI) + 0.125 * Math.sin(k)), share = cut / bore, baffles = Math.floor(length / (0.6 * d));
  const rhoT = X.tube.density[tube];
  const kg = { tubes: n * Math.PI * (od - tw) * tw * length * rhoT, shell: (Math.PI * (ds + ts) * ts * length + (kettle ? headArea(ds) * ts : 0)) * rho * S.nozzles, channels: 2 * Math.PI * (d + tc) * tc * d * rho * S.nozzles,
    covers: 2 * disc * sheet * rho, flanges: 6 * (disc - bore) * sheet * rho, sheets: 2 * disc * sheet * rhoT, baffles: baffles * cut * 0.01 * rho };
  const [thin, heavy, ring] = carbon ? ["720852", "720851", "730791"] : ["721922", "721921", "730721"], clad = tube === "730431" || !carbon ? heavy : "721921";
  const plate = t => usd[t <= 0.01 ? thin : heavy], square = 4 / Math.PI;
  const material = kg.tubes * usd[tube] + kg.shell * plate(ts) + kg.channels * plate(tc) + kg.covers * square * plate(sheet) + kg.flanges * usd[ring] + kg.sheets * square * usd[clad] + kg.baffles * square * plate(0.01);
  const bodyKg = Object.entries(kg).reduce((s, [name, w]) => name === "tubes" ? s : s + w, 0), [a, b] = h.body[body];
  const seam = (t, run) => t > 0.025 ? run * h.seam_per_m_m2 * t * t : 0;
  const hours = n * (2 * sheet + baffles * share * 0.01) * h.drill_per_m + 2 * n * h.roll + n * h.handle + a * bodyKg ** b
    + seam(ts, length + Math.PI * ds * (Math.ceil(length / 3) + 1)) + seam(tc, 2 * (d + 2 * Math.PI * d));
  const price = shells * (material / (1 - X.bolts_share) + hours * X.shop_rate_USD_h);
  return { price, tubes: n, shell_d: d, length, hours: shells * hours, tube_kg: kg.tubes, body_kg: bodyKg, shell_kg: kg.shell };
}

/** Weight of a condenser whose shell holds a vacuum, kg: the exchanger with a thicker shell, stiffened by its baffles (section 26). */
export function vacuumCondenserWeight(area_m2, body = "carbon") {
  const q = buildExchanger({ area_m2, tube_bar: X.least_design_bar, body }), carbon = body === "carbon", c = carbon ? S.corrosion_m : 0, d = q.shell_d;
  const t = Math.max(wall(X.least_design_bar / 10, d, 0.85) + c, S.least_wall_m, vacuumWall(d, 0.6 * d) + c);
  return q.tube_kg + q.body_kg - q.shell_kg + Math.PI * (d + t) * t * q.length * (carbon ? S.density : S.density_stainless) * S.nozzles;
}
