// Random mixtures of water and ethanol, alone, with a third component or with a salt (decision 2027-01-01-01): each flash at T and P is found again from its enthalpy, and the
// enthalpy rises with the temperature.   node validation/ethanol_water_random.mjs [300]
import { system } from "../src/index.js";

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
const N = +(process.argv[2] ?? 300), THIRD = ["methanol", "1-propanol", "acetone", "ethyl-acetate", "ethylene-glycol", "cyclohexane", "acetic-acid"], SALTS = ["NaCl", "KCl", "CaCl2", "CH3COOK"], R = { ok: 0, two: 0 }, bad = [], refused = {};
for (let k = 0; k < N; k++) {
  const kind = k % 3, model = kind === 2 ? "ENRTL" : pick(["NRTL", "UNIQUAC", "WILSON"]), third = kind === 1 ? pick(THIRD) : kind === 2 ? pick(SALTS) : null;
  const components = ["water", "ethanol", ...(third ? [third] : [])], e = rnd(), n = [1 - e, e, ...(third ? [kind === 2 ? 0.05 * rnd() * (1 - e) : rnd()] : [])], t = n.reduce((a, b) => a + b), z = n.map(v => v / t);
  const P = pick([20, 101.325, 300]), T = (kind === 2 ? 278 : 268) + 110 * rnd(), what = `${model} ${components} ${z.map(v => v.toFixed(4))} ${T.toFixed(2)} K ${P} kPa`;
  try {
    const s = system({ components, model }), a = s.flash({ z, T, P }), up = s.flash({ z, T: T + 0.5, P }), b = s.flash({ z, P, H: a.H_J_mol });
    R.ok++; if (a.VF > 0 && a.VF < 1) R.two++;
    if (Math.abs(b.T - T) > 1e-3 || Math.abs(b.VF - a.VF) > 1e-4 || !(up.H_J_mol > a.H_J_mol)) bad.push(`${what}: back at ${b.T}, VF ${a.VF} ${b.VF}`);
  } catch (x) { if (!x.code) throw x; refused[`${model === "ENRTL" ? "salt" : model} ${x.code}`] = (refused[`${model === "ENRTL" ? "salt" : model} ${x.code}`] ?? 0) + 1; if (model !== "ENRTL") bad.push(`${what}: ${x.code} ${x.message.slice(0, 140)}`); }
}
console.log(`${N} mixtures: ${R.ok} calculated (${R.two} boiling), not found again or refused without a salt: ${bad.length}; refused:`, refused);
for (const b of bad) console.log("  ", b);
