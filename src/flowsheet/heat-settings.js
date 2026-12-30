/**
 * What the user set for the heat targets (layer 5; proposal 0031, step A3), saved in the flowsheet document and never seen by the solver:
 *
 *   "heatIntegration": { "dTmin_K": 15, "exclude": ["E2", "T1:condenser"], "include": ["R1"], "network": { "exchangers": [...], "splits": [...] },
 *                       "utilities": [{ "id": "LP steam", "utility": "steam", "P_kPa": 239 }, ...] }
 *
 * dTmin_K: the smallest temperature difference; exclude, include: blocks ("T1") or one of their streams ("T1:condenser") to leave out or to take in, as
 * the targets take them (./heat-targets.js). network: a design of exchangers as ./heat-network.js takes it, without its own dTmin_K (step A6). utilities: the levels of steam,
 * cooling water and refrigeration that the site has (./heat-levels.js, step A4); without the list there is one kind of heating and one of cooling. Only what differs from the defaults is kept, so a flowsheet without own settings is written as before.
 */
import { fail } from "../util/errors.js";
import { checkLevels } from "./heat-levels.js";

/** The example of Linnhoff et al. (1982) as printed by Westphalen and Wolf Maciel; decision 1 of proposal 0031. */
export const DTMIN_DEFAULT_K = 10;
const KEYS = ["dTmin_K", "exclude", "include", "network", "utilities"];
export const EXCHANGER_KEYS = ["id", "hot", "cold", "utility", "duty_kW", "T_hot_out_K", "T_cold_out_K", "hot_after", "cold_after", "U", "level"];
const SPLIT_KEYS = ["id", "stream", "branches", "after"];
const PART = /^(hot|cold|condenser|reboiler|pumparound\d+|stage\d+|effect1)$/;

/** The block of an entry of exclude or include: "T1" of "T1" and of "T1:condenser". `ids`: the blocks there are (a Set or Map); null when it names none. */
export function blockOfEntry(entry, ids) {
  if (ids.has(entry)) return entry;
  const at = entry.lastIndexOf(":");
  return at > 0 && ids.has(entry.slice(0, at)) && PART.test(entry.slice(at + 1)) ? entry.slice(0, at) : null;
}
/** Does entry `a` name `b`, or the block whose stream `b` is? */
export const covers = (a, b) => a === b || b.startsWith(`${a}:`);

/** The shape of a design of exchangers, before any stream is looked at; broken(text): the error to throw. */
export function checkNetworkShape(network, broken) {
  if (typeof network !== "object" || Array.isArray(network) || !Array.isArray(network?.exchangers)) throw broken("give the design as { exchangers: [{ id, hot, cold, duty_kW }] }.");
  const strange = Object.keys(network).filter(k => !["dTmin_K", "exchangers", "splits"].includes(k));
  if (strange.length) throw broken(`unknown key "${strange[0]}". Known: dTmin_K, exchangers, splits.`);
  if (network.splits != null && !Array.isArray(network.splits)) throw broken("splits must be a list of { id, stream, branches }.");
  const ids = new Set();
  for (const x of [...network.exchangers, ...(network.splits ?? [])]) {
    if (!x || typeof x !== "object" || typeof x.id !== "string" || !x.id) throw broken("every exchanger and every split needs an id, a short text such as \"X1\".");
    if (ids.has(x.id)) throw broken(`the id ${x.id} is used twice.`);
    ids.add(x.id);
  }
  for (const s of network.splits ?? []) for (let k = 1; k <= (s.branches?.length ?? 0); k++) if (ids.has(`${s.id}.${k}`)) throw broken(`the id ${s.id}.${k} is the name of a branch of ${s.id}: choose another.`);
}

/** A saved design: a copy without empty keys. Whether its streams are there is found when it is calculated, so that a changed flowsheet still opens. */
function savedNetwork(v, bad) {
  checkNetworkShape(v, text => bad(`is not a design of exchangers: ${text}`, "network"));
  if (v.dTmin_K != null) throw bad("must not hold dTmin_K: the smallest temperature difference stands beside it, in heatIntegration.", "network");
  const tidy = (x, keys, texts, numbers) => {
    const strange = Object.keys(x).find(k => !keys.includes(k));
    if (strange) throw bad(`holds a wrong entry: ${x.id}: unknown key "${strange}". Known: ${keys.join(", ")}.`, "network");
    for (const k of texts) if (x[k] != null && typeof x[k] !== "string") throw bad(`holds a wrong entry: ${x.id}: ${k} must be a text.`, "network");
    for (const k of numbers) if (x[k] != null && !(typeof x[k] === "number" && Number.isFinite(x[k]))) throw bad(`holds a wrong entry: ${x.id}: ${k} must be a number.`, "network");
    return JSON.parse(JSON.stringify(Object.fromEntries(keys.filter(k => x[k] != null).map(k => [k, x[k]]))));
  };
  const exchangers = v.exchangers.map(x => tidy(x, EXCHANGER_KEYS, ["hot", "cold", "utility", "hot_after", "cold_after", "level"], ["duty_kW", "T_hot_out_K", "T_cold_out_K"])), splits = (v.splits ?? []).map(x => tidy(x, SPLIT_KEYS, ["stream", "after"], []));
  return { exchangers, ...(splits.length ? { splits } : {}) };
}

/** The settings, checked for their shape: a copy with only what differs from the defaults, or null when nothing does. Throws BAD_INPUT. */
export function checkHeatSettings(v, who = "flowsheet.heatIntegration") {
  const bad = (text, field = null) => fail("BAD_INPUT", `${who}${field ? `.${field}` : ""} ${text}`, { where: [{ field: field ? `${who}.${field}` : who }] });
  if (v == null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw bad("must be an object such as { dTmin_K: 10, exclude: [\"E2\"], include: [\"R1\"] }.");
  const strange = Object.keys(v).filter(k => !KEYS.includes(k));
  if (strange.length) throw bad(`has an unknown key "${strange[0]}". Known: ${KEYS.join(", ")}.`);
  const out = {};
  if (v.dTmin_K != null) {
    if (typeof v.dTmin_K !== "number" || !Number.isFinite(v.dTmin_K) || v.dTmin_K < 0) throw bad(`must be a number of 0 or more (got ${JSON.stringify(v.dTmin_K)}).`, "dTmin_K");
    if (v.dTmin_K !== DTMIN_DEFAULT_K) out.dTmin_K = v.dTmin_K;
  }
  for (const k of ["exclude", "include"]) {
    if (v[k] == null) continue;
    if (!Array.isArray(v[k]) || !v[k].every(id => typeof id === "string" && id)) throw bad("must be a list of block ids, e.g. [\"R1\"].", k);
    if (v[k].length) out[k] = [...new Set(v[k])];
  }
  if (v.network != null) out.network = savedNetwork(v.network, bad);
  if (v.utilities != null) { const list = checkLevels(v.utilities, text => bad(text, "utilities")); if (list.length) out.utilities = list; }
  const both = (out.include ?? []).find(id => out.exclude?.includes(id));
  if (both) throw bad(`names ${both} in exclude and in include: choose one.`);
  return Object.keys(out).length ? out : null;
}

const GONE = " (deleted)";
/** The block of a stream's name that was deleted ("E3" of "E3 (deleted):hot"), or null. */
export const deletedBlock = name => { const at = String(name ?? "").indexOf(`${GONE}:`); return at > 0 ? name.slice(0, at) : null; };

/**
 * The flowsheet `next` without settings for blocks that `before` had and `next` has not: a new block that gets the free id must not take them over. The
 * exchangers of the design stay, so that the page can say why they have no place, but on a stream name that no block can get ("E3 (deleted):hot").
 */
export function forgetGoneBlocks(before, next) {
  const s = next?.heatIntegration;
  if (!s) return next;
  const now = new Set(next.blocks.map(b => b.id)), gone = (before?.blocks ?? []).map(b => b.id).filter(id => !now.has(id)), keep = list => (list ?? []).filter(e => !gone.some(id => covers(id, e)));
  if (!gone.length) return next;
  const mark = name => { const id = name == null ? null : blockOfEntry(name, new Set(gone)); return id && id !== name ? `${id}${GONE}${name.slice(id.length)}` : name; };
  const marked = (x, keys) => ({ ...x, ...Object.fromEntries(keys.filter(k => x[k] != null).map(k => [k, mark(x[k])])) });
  const network = s.network && { exchangers: s.network.exchangers.map(x => marked(x, ["hot", "cold"])), splits: (s.network.splits ?? []).map(x => marked(x, ["stream"])) };
  const { heatIntegration: _old, ...rest } = next, left = checkHeatSettings({ ...s, exclude: keep(s.exclude), include: keep(s.include), ...(network ? { network } : {}) });
  return left ? { ...rest, heatIntegration: left } : rest;
}
