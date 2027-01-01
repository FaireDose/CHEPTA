/**
 * How far the engine is from every measured value of salts in water with methanol or ethanol (validation/data/electrolytes/salts_with_alcohol.json; decision 2026-12-31-05):
 * vapour pressure and vapour composition through bubbleP, solubility through a flash of an oversaturated mixture, and whether a solution that was measured clear stays clear.
 *
 *   node validation/salts_with_alcohol_table.mjs [part of parts, for example 1/4] [--rows]
 *
 * All rows are counted here, the fitted ones too; the errors on rows held back stand in the report of validation/python/enrtl_alcohol_fit.py.
 */
import { readFileSync } from "node:fs";
import { system } from "../src/index.js";
import { isCheptaError } from "../src/util/errors.js";

const [me, of] = (process.argv[2]?.includes("/") ? process.argv[2] : "1/1").split("/").map(Number), show = process.argv.includes("--rows");
const { sets } = JSON.parse(readFileSync(new URL("./data/electrolytes/salts_with_alcohol.json", import.meta.url), "utf8"));
const ID = { KCH3COO: "CH3COOK", NaCH3COO: "CH3COONa" }, KG = { water: 0.01801528, methanol: 0.03204186, ethanol: 0.04606844 };
const out = [];
sets.forEach((s, k) => {
  if (k % of !== me - 1 || !["vle", "vle4", "pressure", "solubility"].includes(s.kind)) return;
  const four = s.kind === "vle4", ids = ["water", ...(four ? ["methanol", "ethanol"] : [s.alcohol]), ID[s.salt] ?? s.salt];
  const e = { P: [], y: [], s: [] }, no = new Map(); let crystals = 0, clear = 0;
  for (const r of s.rows) {
    if (s.source.startsWith("j.fluid.2005") || s.source.startsWith("j.fluid.2006")) break;   // lithium salts in dry alcohol: the salts are not in the method
    let T, xs, m, P, y;
    if (four) [T, xs, m, P, y] = [r[0], [r[1], r[2]], r[3], r[4], r[6]]; else [T, xs, m, P, y] = [r[0], [r[1]], r[2], r[3], r[4]];
    const xw = Math.max(0, 1 - xs.reduce((a, b) => a + b, 0)), kg = xw * KG.water + xs.reduce((a, x, i) => a + x * KG[ids[i + 1]], 0);
    try {
      const sys = system({ components: ids, model: "ENRTL" });
      const at = m => { const n = [xw, ...xs, m * kg], F = n.reduce((a, b) => a + b, 0); return n.map(v => v / F); };
      if (s.kind === "solubility") {
        const f = sys.flash({ z: at(m * 1.6 + 0.02), T, P: 400 }), l = f.phases.find(p => p.type === "liquid"), solid = f.phases.some(p => p.type === "solid");
        if (!solid) throw Object.assign(new Error("no crystal at 1.6 times the measured solubility"), { code: "CLEAR" });
        const c = l.composition, w = c.slice(0, -1).reduce((a, v, i) => a + v * KG[ids[i]], 0), mc = c.at(-1) / w;
        e.s.push(Math.log(mc / m)); if (show) console.log(s.source, s.salt, s.alcohol, T, r[1].toFixed(3), m.toFixed(4), mc.toFixed(4));
      } else {
        const b = sys.bubbleP(at(m), T); e.P.push(Math.log(b.P / P));
        if (y !== undefined) e.y.push(b.y[four ? 2 : 1] - y);
        if (show) console.log(s.source, s.salt, s.alcohol, T, xs.join(" "), m, P, b.P.toFixed(3), y ?? "", y === undefined ? "" : b.y[four ? 2 : 1].toFixed(3));
        if (m > 0) { clear++; if (sys.flash({ z: at(m), T, P: 400 }).phases.some(p => p.type === "solid")) { crystals++; if (show) console.log("   crystals"); } }
      }
    } catch (err) { if (!isCheptaError(err) && err.code !== "CLEAR") throw err; const key = `${err.code} ${err.message.slice(0, 130)}`; no.set(key, (no.get(key) ?? 0) + 1); }
  }
  const f = (a, t) => (a.length ? `${t} ${(a.reduce((u, v) => u + Math.abs(v), 0) / a.length).toFixed(3)} / ${Math.max(...a.map(Math.abs)).toFixed(3)} (mean ${(a.reduce((u, v) => u + v, 0) / a.length).toFixed(3)}, ${a.length})  ` : "");
  out.push(`${s.kind} ${s.salt} ${four ? "methanol + ethanol" : s.alcohol} ${s.source}: ${f(e.P, "ln P")}${f(e.y, "y")}${f(e.s, "ln solubility")}${clear ? `crystals in ${crystals} of ${clear} clear solutions` : ""}${[...no].map(([k, v]) => `\n    ${v} not: ${k}`).join("")}`);
});
console.log(out.join("\n"));
