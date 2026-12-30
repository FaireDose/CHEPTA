/** A design of heat exchangers (./heat-network.js) in plain words and short tables, for the command line and the assistant's tool. */
const n = x => { const v = +Number(x).toPrecision(4); return (Object.is(v, -0) ? 0 : v).toLocaleString("en-US", { maximumFractionDigits: 6, useGrouping: false }); };
/** Rounded down, so that the number can be used as a duty. */
const down = x => { if (!(x > 0)) return "0"; const d = 10 ** (Math.floor(Math.log10(x)) - 3), v = Math.floor(x / d * (1 + 1e-9)) * d; return n(v); };
const C = T => (T == null ? "" : (T - 273.15).toFixed(1));

/** The rows padded to columns; `words` are the columns with text. */
const table = (rows, words = [0]) => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((v, i) => (words.includes(i) ? String(v).padEnd(w[i]) : String(v).padStart(w[i]))).join("  ").trimEnd()); };

export function heatNetworkText(d) {
  const t = d.targets, now = d.today, rem = d.remaining, X = d.exchangers.filter(x => x.kind === "exchanger"), area = X.some(x => x.area_m2 != null);
  const head = ["kW", ...(now ? ["today"] : []), "this design", "least possible"], row = (name, k) => [name, ...(now ? [n(now[k])] : []), n(rem[k]), n(t[k])];
  const lines = table([head, row("heating", "hot_utility_kW"), row("cooling", "cold_utility_kW")]);
  const u = d.units, more = rem.hot_utility_kW - t.hot_utility_kW;
  lines.push("", `Smallest temperature difference ${n(d.dTmin_K)} K. Units: ${u.count} (${u.exchangers} between streams, ${u.heaters} heating, ${u.coolers} cooling). Usual for these streams: ${u.usual.fewest} at the fewest${u.usual.with_least_heating > u.usual.fewest ? `, ${u.usual.with_least_heating} with the least heating` : ""}; a guide, not a limit.`);
  if (X.length) {
    lines.push("", ...table([["exchanger", "hot stream", "cold stream", "kW", "hot °C", "cold °C", "closest K", "could move kW", ...(area ? ["m²"] : [])],
      ...X.map(x => [x.id, x.hot.branch ? `${x.hot.stream} (${x.hot.branch})` : x.hot.stream, x.cold.branch ? `${x.cold.stream} (${x.cold.branch})` : x.cold.stream, n(x.duty_kW), `${C(x.hot.T_in_K)} > ${C(x.hot.T_out_K)}`, `${C(x.cold.T_in_K)} > ${C(x.cold.T_out_K)}`, x.dT_min_K.toFixed(1), down(x.largest_duty_kW), ...(area ? [x.area_m2 == null ? "" : n(x.area_m2)] : [])])], [0, 1, 2]));
  }
  const by = !!d.utilities, takes = x => (by ? [x.level ?? "none fits"] : []);
  const util = [...d.exchangers.filter(x => x.kind !== "exchanger").map(x => { const s = x.hot ?? x.cold; return [s.stream, x.id, x.kind === "heater" ? "heating" : "cooling", ...takes(x), n(x.duty_kW), C(s.T_in_K), C(s.T_out_K)]; }), ...d.uncovered.map(q => [q.stream, "not placed", q.needs, ...takes(q), n(q.duty_kW), C(q.T_from_K), C(q.T_to_K)])];
  lines.push("", ...(util.length ? table([["still needs", "by", "", ...(by ? ["utility"] : []), "kW", "from °C", "to °C"], ...util], by ? [0, 1, 2, 3] : [0, 1, 2]) : ["Every stream reaches its temperature without steam or cooling water."]));
  // where the heat above the least possible comes from; the lines add up to it
  const place = heating => (t.pinch ? `${heating ? "below" : "above"} the pinch` : heating ? "that other streams could give" : "that other streams could use");
  const why = [...X.filter(x => x.cross_pinch_kW).map(x => [`${x.id} moves heat from above to below the pinch`, n(x.cross_pinch_kW)]), ...d.splits.filter(s => s.cross_pinch_kW).map(s => [`the branches of ${s.id} mix at different temperatures`, n(s.cross_pinch_kW)]),
    ...d.exchangers.filter(x => x.misplaced_kW).map(x => [`${x.id} ${x.kind === "heater" ? "gives heat" : "takes heat away"} ${place(x.kind === "heater")}`, n(x.misplaced_kW)]), ...d.uncovered.filter(q => q.misplaced_kW).map(q => [`${q.stream} still needs ${q.needs === "heating" ? "heat" : "to give away heat"} ${place(q.needs === "heating")}`, n(q.misplaced_kW)])];
  if (why.length) lines.push("", ...table([["heat that could still be reused, and where", "kW"], ...why, ["together", n(more)]]));
  if (t.pinch) lines.push("", `Pinch: ${C(t.pinch.T_hot_K)} °C for hot streams, ${C(t.pinch.T_cold_K)} °C for cold ones. Hot streams above it should heat cold ones above it, and below it the same.`);
  for (const w of d.warnings) lines.push("", `Warning: ${w.message}`);
  if (d.unplaced.length) lines.push("", "Not placed:", ...d.unplaced.map(q => `  ${q.message}`));
  for (const x of d.notes) lines.push("", x);
  return `${lines.join("\n")}\n`;
}
