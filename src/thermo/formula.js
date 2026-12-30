/**
 * Chemical formulas as atom counts, and the atoms of Modified UNIFAC 2.0 subgroups (src/data/mod-unifac-2.json, from
 * the thermo library's DOUFSG with the corrections of validation/python/mod_unifac_2.py): the atom balance that groups
 * must pass against a component's formula (docs/DATA_RULES.md section 7; proposal 0012, step 5). parseSpecies() reads a formula
 * with a charge (ions; proposal 0035, step E1); parseFormula() refuses one, so a component can never be an ion.
 */
import modUnifac from "../data/mod-unifac-2.json" with { type: "json" };

/** A chemical formula as atom counts ("C6H6O3" -> { C: 6, H: 6, O: 3 }); parentheses allowed. Throws on what it cannot read. */
export function parseFormula(formula) {
  const s = String(formula ?? "").replace(/\s+/g, "");
  if (!s) return null;
  let i = 0;
  const group = () => {
    const out = {};
    while (i < s.length && s[i] !== ")") {
      let part;
      if (s[i] === "(") { i++; part = group(); if (s[i] !== ")") throw new Error(`Formula "${formula}": a ( is not closed.`); i++; }
      else {
        const m = /^[A-Z][a-z]?/.exec(s.slice(i));
        if (!m) throw new Error(`Formula "${formula}": cannot read "${s.slice(i)}".`);
        i += m[0].length;
        part = { [m[0]]: 1 };
      }
      const n = /^\d+/.exec(s.slice(i));
      const k = n ? Number(n[0]) : 1;
      if (n) i += n[0].length;
      for (const [el, c] of Object.entries(part)) out[el] = (out[el] ?? 0) + c * k;
    }
    return out;
  };
  const out = group();
  if (i < s.length) throw new Error(`Formula "${formula}": a ) has no (.`);
  return out;
}

/**
 * A formula that may carry a charge, written last: "SO4-2", "Na+", "Ca+2" (sign, then number), or "SO4^2-", "Ca^2+" (after ^).
 * Digits in front of a sign without ^ belong to the atoms ("NH4+", "NO3-"). Where that reading is probably not what was
 * meant ("Ca2+", "SO42-"), it throws and says how to write it. The usual prefix of an isomer is skipped: "p-C6H4(COO)2-2".
 * @returns {{atoms: Object<string, number>, charge: number}|null}  null for an empty formula
 */
export function parseSpecies(formula) {
  const s = String(formula ?? "").replace(/\s+/g, "").replace(/\u2212/g, "-").replace(/^(?:cis|trans|[omp])-/, "");
  if (!s) return null;
  const caret = /^(.+)\^(?:(\d*)([+-])|([+-])(\d+))$/.exec(s);
  const plain = caret ? null : /^(.*[^+-])([+-])(\d*)$/.exec(s);
  if (!caret && !plain) return { atoms: parseFormula(s), charge: 0 };
  const [body, sign, digits] = caret ? [caret[1], caret[3] ?? caret[4], caret[2] ?? caret[5]] : [plain[1], plain[2], plain[3]];
  const charge = (sign === "+" ? 1 : -1) * (digits ? Number(digits) : 1);
  if (charge === 0) throw new Error(`Formula "${formula}": a charge of zero is not written.`);
  if (plain && !digits && (/^[A-Z][a-z]?\d+$/.test(body) || /\d\d$/.test(body))) {
    const n = body.slice(-1), rest = body.slice(0, -1);
    throw new Error(`Formula "${formula}" can be read in two ways. Write the charge last, "${rest}${sign}${n}", or after ^, "${rest}^${n}${sign}"; for one charge on ${body} write "${body}^${sign}".`);
  }
  return { atoms: parseFormula(body), charge };
}

/** A charge as text: "+2", "-1", "0". */
export const chargeText = q => `${q > 0 ? "+" : ""}${+q.toPrecision(6)}`;

const show = o => Object.entries(o).sort().map(([el, k]) => `${el}${k === 1 ? "" : k}`).join("");

/**
 * The atom balance of Modified UNIFAC 2.0 subgroups against a formula.
 * @param {Object<string, number>} groups  subgroup id -> count
 * @param {string|null} formula
 * @returns {{atoms, formula, diff, ok, oneHOver, unknown: string[], text: string}}  ok is null when there is nothing to
 *          check against; oneHOver: H above the formula, one per ring, as when a substituted ring carbon is counted in
 *          the ring's subgroup (the way DDBST counts it; allowed): one H, or as many as the groups have whole-ring
 *          subgroups (THF, (CH2)2CB, FURFURAL; isosorbide's two THF rings: two H)
 */
// the subgroups that stand for a whole ring (or most of one), in which DDBST counts a substituted ring carbon
const RING_SUBGROUPS = new Set(["THF", "(CH2)2CB", "FURFURAL"]);

export function atomBalance(groups, formula) {
  const sub = modUnifac.subgroups;
  const atoms = {}, unknown = [];
  for (const [id, n] of Object.entries(groups ?? {})) {
    const a = sub[id]?.atoms;
    if (!a) { unknown.push(id); continue; }
    for (const [el, k] of Object.entries(a)) atoms[el] = (atoms[el] ?? 0) + n * k;
  }
  let want = null;
  try { want = parseFormula(formula); } catch { want = null; }
  if (!want) return { atoms, formula: null, diff: null, ok: null, oneHOver: false, unknown, text: "no formula to check against" };
  const els = [...new Set([...Object.keys(atoms), ...Object.keys(want)])].sort();
  const diff = Object.fromEntries(els.map(el => [el, (atoms[el] ?? 0) - (want[el] ?? 0)]).filter(([, d]) => d !== 0));
  const ok = !unknown.length && !Object.keys(diff).length;
  const rings = Object.entries(groups ?? {}).filter(([id]) => RING_SUBGROUPS.has(sub[id]?.name)).reduce((a, [, n]) => a + n, 0);
  const oneHOver = !unknown.length && Object.keys(diff).length === 1 && diff.H >= 1 && diff.H <= Math.max(1, rings);
  const text = unknown.length ? `cannot check: no atoms known for ${unknown.map(id => sub[id]?.name ?? id).join(", ")}`
    : ok ? `the groups add up to ${show(atoms)}, the formula`
      : `the groups add up to ${show(atoms) || "nothing"}; the formula is ${show(want)} (${Object.entries(diff).map(([el, d]) => `${d > 0 ? "+" : ""}${d} ${el}`).join(", ")})${oneHOver ? (diff.H === 1 ? ": one H over, as when a substituted ring carbon is counted in the ring's subgroup" : `: ${diff.H} H over, as when a substituted ring carbon is counted in each ring's subgroup`) : ""}`;
  return { atoms, formula: want, diff, ok, oneHOver, unknown, text };
}
