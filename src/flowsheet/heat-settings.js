/**
 * What the user set for the heat targets (layer 5; proposal 0031, step A3), saved in the flowsheet document and never seen by the solver:
 *
 *   "heatIntegration": { "dTmin_K": 15, "exclude": ["E2", "T1:condenser"], "include": ["R1"] }
 *
 * dTmin_K: the smallest temperature difference; exclude, include: blocks ("T1") or one of their streams ("T1:condenser") to leave out or to take in, as
 * the targets take them (./heat-targets.js). Only what differs from the defaults is kept, so a flowsheet without own settings is written as before.
 */
import { fail } from "../util/errors.js";

/** The example of Linnhoff et al. (1982) as printed by Westphalen and Wolf Maciel; decision 1 of proposal 0031. */
export const DTMIN_DEFAULT_K = 10;
const KEYS = ["dTmin_K", "exclude", "include"];
const PART = /^(hot|cold|condenser|reboiler|pumparound\d+|stage\d+|effect1)$/;

/** The block of an entry of exclude or include: "T1" of "T1" and of "T1:condenser". `ids`: the blocks there are (a Set or Map); null when it names none. */
export function blockOfEntry(entry, ids) {
  if (ids.has(entry)) return entry;
  const at = entry.lastIndexOf(":");
  return at > 0 && ids.has(entry.slice(0, at)) && PART.test(entry.slice(at + 1)) ? entry.slice(0, at) : null;
}
/** Does entry `a` name `b`, or the block whose stream `b` is? */
export const covers = (a, b) => a === b || b.startsWith(`${a}:`);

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
  const both = (out.include ?? []).find(id => out.exclude?.includes(id));
  if (both) throw bad(`names ${both} in exclude and in include: choose one.`);
  return Object.keys(out).length ? out : null;
}

/** The flowsheet `next` without settings for blocks that `before` had and `next` has not: a new block that gets the free id must not take them over. */
export function forgetGoneBlocks(before, next) {
  const s = next?.heatIntegration;
  if (!s) return next;
  const now = new Set(next.blocks.map(b => b.id)), gone = (before?.blocks ?? []).map(b => b.id).filter(id => !now.has(id)), keep = list => (list ?? []).filter(e => !gone.some(id => covers(id, e)));
  if (!gone.length) return next;
  const { heatIntegration: _old, ...rest } = next, left = checkHeatSettings({ ...s, exclude: keep(s.exclude), include: keep(s.include) });
  return left ? { ...rest, heatIntegration: left } : rest;
}
