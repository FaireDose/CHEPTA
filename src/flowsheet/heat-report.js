/** The heat targets (./heat-targets.js) in plain words and as a table, for the command line and the assistant's tool. */
const n = x => { const v = +Number(x).toPrecision(4); return (Object.is(v, -0) ? 0 : v).toLocaleString("en-US", { maximumFractionDigits: 6, useGrouping: false }); };
const C = T => (T == null ? "" : (T - 273.15).toFixed(1));

/** One paragraph: what the plant uses, what would be enough, where the pinch is, and what stands in the wrong place. */
export function heatTargetsWords(t) {
  const c = t.current, small = 1e-6 * (c.hot_kW + c.cold_kW + t.hot_utility_kW + t.cold_utility_kW), said = [];
  const one = (verb, now, least) => (now <= small && least <= small ? `This plant needs no ${verb}.` : Math.abs(now - least) <= small ? `This plant uses ${n(now)} kW of ${verb}, and that is the least it can do with.`
    : now > least ? `This plant uses ${n(now)} kW of ${verb}; ${n(least)} kW would be enough.` : `This plant uses ${n(now)} kW of ${verb}, less than the ${n(least)} kW of the target: its exchangers work with a smaller temperature difference.`);
  said.push(one("heating", c.hot_kW, t.hot_utility_kW), one("cooling", c.cold_kW, t.cold_utility_kW));
  said.push(t.pinch ? `Pinch: ${C(t.pinch.T_hot_K)} °C on the hot side, ${C(t.pinch.T_cold_K)} °C on the cold side (smallest temperature difference ${n(t.dTmin_K)} K).` : `Smallest temperature difference ${n(t.dTmin_K)} K; there is no pinch.`);
  const wrong = [...t.blocks.filter(b => b.note).map(b => `${b.id} ${b.note}`), ...t.matches.filter(m => m.cross_pinch_kW > 0).map(m => `${m.id} carries ${n(m.cross_pinch_kW)} kW across the pinch`)];
  if (t.pinch && wrong.length) said.push(`${wrong.join("; ")}.`);
  return said.join(" ");
}

export function heatTargetsText(t) {
  const table = rows => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((v, i) => (i && !/[a-z]/.test(rows[1][i]) && rows[0][i] !== "" ? String(v).padStart(w[i]) : String(v).padEnd(w[i]))).join("  ").trimEnd()); };
  const lines = [heatTargetsWords(t), "", ...table([["kW", "now", "at least", "too much"], ["heating", n(t.current.hot_kW), n(t.hot_utility_kW), n(t.current.excess_hot_kW)], ["cooling", n(t.current.cold_kW), n(t.cold_utility_kW), n(t.current.excess_cold_kW)]])];
  if (t.blocks.length) lines.push("", ...table([["heated or cooled by utilities", "kW", "above pinch", "below pinch", ""], ...t.blocks.map(b => [b.id, n(b.duty_kW), n(b.above_pinch_kW), n(b.below_pinch_kW), b.note ?? ""])]));
  if (t.matches.length) lines.push("", ...table([["exchangers between streams", "kW", "across the pinch"], ...t.matches.map(m => [m.id, n(m.duty_kW), n(m.cross_pinch_kW)])]));
  lines.push("", ...table([["stream", "from °C", "to °C", "kW", ""], ...t.streams.map(s => [`${s.id}`, C(s.T_supply_K), C(s.T_target_K), `${s.kind === "hot" ? "-" : ""}${n(s.duty_kW)}`, s.included ? "" : `left out: ${s.reason}`])]));
  for (const x of t.notes) lines.push("", x);
  for (const w of t.warnings) lines.push("", `Warning: ${w.message}`);
  return `${lines.join("\n")}\n`;
}
