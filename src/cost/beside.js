/**
 * What stands beside the process: a checklist with each estimate (docs/COST_METHOD.md, section 11; decision 2026-12-29-01). No size and no price is made up here.
 *
 *   besideThePlant({ machines, operating }, answers) → { items, left_out, open, text, share }
 *
 * Each of the seven parts is in one state:
 *   "drawn"       it is in the machine list: drawn, or added as equipment;
 *   "bought"      it is bought as a utility or a service, and the price you gave holds it;
 *   "not needed"  nothing in the drawing uses it;
 *   "left out"    you said that it is not counted;
 *   "open"        nobody said anything yet: it is not counted either.
 * The user's answer goes before what CHEPTA finds. `operating`: the answer of operating.js when it was asked for; without it a utility has no price.
 */
import DATA from "../data/process-ranges.json" with { type: "json" };
import { fail } from "../util/errors.js";

/** The parts and, for each, the words by which an added piece of equipment is recognised. */
export const BESIDE = Object.freeze([
  { id: "boiler", name: "boiler", words: /\bboiler|steam (generator|plant)\b/i, kinds: ["solid-fuel-boiler"], uses: ["steam", "hot water"] },
  { id: "cooling_tower", name: "cooling tower", words: /cooling tower/i, uses: ["cooling water"] },
  { id: "waste_water", name: "waste water treatment", words: /waste ?water|effluent|sewage/i },
  { id: "electrical", name: "electrical supply", words: /transformer|switch ?gear|substation|electrical (supply|system)/i, how: "The wiring at each machine is in its installation factor. Transformers and switchgear of the plant are not, and the price of electricity does not hold them." },
  { id: "control", name: "control", words: /control (system|room)|\bDCS\b/i, how: "The instruments at each machine are in its installation factor. The control system and its room are not." },
  { id: "storage", name: "storage", words: /\b(storage|silo)\b/i, machine: "storage tank" },
  { id: "buildings", name: "buildings", words: /\bbuilding|\bhall\b|warehouse/i, how: "The plant cost holds a share for a warehouse and the site. A hall, offices and a laboratory are not in it." },
].map(Object.freeze));
export const BESIDE_IDS = Object.freeze(BESIDE.map(b => b.id));
/** What a user can answer. */
export const BESIDE_ANSWERS = Object.freeze(["drawn", "bought", "not needed", "left out"]);
export const BESIDE_SHARE = DATA.beside;

/** Check the answers: { "<part>": "drawn" | "bought" | "not needed" | "left out" }. */
export function checkBeside(o, who = "cost") {
  if (o == null) return;
  if (typeof o !== "object" || Array.isArray(o)) throw fail("BAD_INPUT", `${who}: beside is an object such as { "storage": "left out" }.`);
  for (const [k, v] of Object.entries(o)) {
    if (!BESIDE_IDS.includes(k)) throw fail("BAD_INPUT", `${who}: beside: unknown part "${k}". Known: ${BESIDE_IDS.join(", ")}.`);
    if (!BESIDE_ANSWERS.includes(v)) throw fail("BAD_INPUT", `${who}: beside, ${k}: say ${BESIDE_ANSWERS.map(x => `"${x}"`).join(", ")} (got ${JSON.stringify(v)}).`);
  }
}

const list = w => (w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w.at(-1)}` : w[0]);
const MEANS = { drawn: "you say that it is drawn or added", bought: "you say that it is bought, and that its price holds it", "not needed": "you say that it is not needed", "left out": "you left it out" };

export function besideThePlant({ machines = [], operating = null }, answers = {}) {
  // a pump or an exchanger that serves such a part is not the part itself
  const helps = m => ["pump", "blower", "compressor", "motor", "heat exchanger", "condenser"].includes(m.kind) || /\b(pump|fan|motor)s?\b/i.test(m.name ?? "");
  const lines = operating?.lines ?? [], used = operating?.utilities?.uses ?? null;
  const find = b => {
    const own = machines.filter(m => (b.machine && m.kind === b.machine) || b.kinds?.includes(m.item_kind) || (!m.simulated && !helps(m) && [m.name, m.note, m.id].some(t => typeof t === "string" && b.words.test(t))));
    if (own.length) return { state: "drawn", how: `${own.map(m => m.id).join(", ")} in the machine list` };
    if (b.uses && used) {
      const need = b.uses.filter(u => used.some(x => x.utility === u));
      if (!need.length) return { state: "not needed", how: `nothing in the drawing uses ${b.uses.join(" or ")}` };
      const paid = need.filter(u => { const l = lines.filter(x => x.group === "utilities" && x.id.startsWith(u)); return l.length && l.every(x => x.status === "priced" && x.cost_year > 0); });
      return paid.length === need.length ? { state: "bought", how: `your price of ${need.join(" and ")} holds it` } : { state: "open", how: `${need.filter(u => !paid.includes(u)).join(" and ")} is used and has no price` };
    }
    if (b.id === "waste_water") {
      const waste = lines.filter(l => l.group === "waste" && l.cost_year > 0);
      if (waste.length) return { state: "bought", how: `your price of the waste ${waste.map(l => l.id).join(", ")} holds its treatment` };
    }
    return { state: "open", how: b.how ?? "not in the machine list" };
  };
  const items = BESIDE.map(b => { const mine = answers?.[b.id], found = find(b); return { id: b.id, name: b.name, state: mine ?? found.state, how: mine && mine !== found.state ? MEANS[mine] : found.how, yours: mine != null, found: found.state }; });
  const left_out = items.filter(i => i.state === "left out").map(i => i.id), open = items.filter(i => i.state === "open").map(i => i.id), names = ids => list(items.filter(i => ids.includes(i.id)).map(i => i.name)), s = DATA.beside;
  const text = left_out.length || open.length ? `Not in the plant cost: ${[left_out.length ? `${names(left_out)} (left out by you)` : null, open.length ? `${names(open)} (not answered yet)` : null].filter(Boolean).join("; ")}. In published studies what stands beside the process held ${Math.round(100 * s.low)} to ${Math.round(100 * s.high)} % of the capital.` : "What stands beside the process is drawn, bought or not needed.";
  return { items, left_out, open, text, share: { low: s.low, high: s.high } };
}
