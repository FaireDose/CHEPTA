// Retakes docs/images/hda-plant.png: opens hda-plant.chepta.json in the workbench, lets it solve, checks the numbers
// against the request solved without the workbench, checks the drawing for overlaps, and takes the screenshot.
//
//   npm run build && node docs/images/hda-plant/take-picture.mjs [out.png]
//
// Needs Playwright with Chromium (not a dependency of CHEPTA). Exits with 1, and writes no picture, when a check fails.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "../../..");
const { chromium } = createRequire(import.meta.url)("playwright");
const { run } = await import(join(root, "dist/chepta.mjs"));
const out = process.argv[2] ?? join(here, "../hda-plant.png");
const project = readFileSync(join(here, "hda-plant.chepta.json"), "utf8");
const WIDTH = 1078, HEIGHT = 1000;   // below 1080 the Results panel stands under the drawing (docs/UI_GUIDE.md, section 4)

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2, colorScheme: "dark" });
await page.setContent(`<!doctype html><html data-theme="dark"><meta charset="utf-8"><style>body{margin:0;background:#14171a}</style><div id="app"></div></html>`);
await page.addScriptTag({ path: join(root, "dist/chepta.js") });
const t0 = Date.now();
await page.evaluate(p => { window.wb = CHEPTA.app("#app", { project: JSON.parse(p) }); }, project);
await page.waitForFunction(() => /Solved|Not solved/.test(document.querySelector(".fa-status")?.textContent ?? ""), null, { timeout: 90000 });
const status = await page.evaluate(() => document.querySelector(".fa-status").textContent);
console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s: ${status}`);
const problems = [];
if (!/Solved/.test(status) || /Not solved/.test(status)) problems.push(`not solved: ${status}`);

// ---- the view, as a person sets it: Fit, one step of Ctrl + mouse wheel, then scrolled past the empty left margin
await page.evaluate(() => document.querySelector('[data-fk="fs-zoom-fit"]').click());
const canvas = await page.locator(".fs-wrap").boundingBox();
await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + 200);
await page.keyboard.down("Control"); await page.mouse.wheel(0, -100); await page.keyboard.up("Control");
await page.waitForTimeout(300);
await page.evaluate(() => {
  const w = document.querySelector(".fs-wrap"), b = w.getBoundingClientRect(), all = [...w.querySelectorAll("text, .fs-shape, .fs-source, .fs-handle")].map(e => e.getBoundingClientRect());
  const left = Math.min(...all.map(r => r.left)), right = Math.max(...all.map(r => r.right));
  w.scrollLeft += (left + right) / 2 - (b.left + b.right) / 2;
});

// ---- the drawing, by numbers: every text, unit shape, port mark and line, in drawing units
const drawing = await page.evaluate(() => {
  const svg = document.querySelector("svg.fs-canvas"), inv = svg.getScreenCTM().inverse();
  const box = el => {
    const r = el.getBoundingClientRect(), p = new DOMPoint(r.left, r.top).matrixTransform(inv), q = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
    return { x0: p.x, y0: p.y, x1: q.x, y1: q.y };
  };
  const items = [];
  for (const t of svg.querySelectorAll("text")) items.push({ kind: "label", name: t.textContent, owner: t.closest("[data-block]")?.dataset.block ?? null, ...box(t) });
  for (const b of svg.querySelectorAll("[data-block]")) items.push({ kind: "unit", name: b.dataset.block, owner: b.dataset.block, ...box(b.querySelector(".fs-shape")) });
  for (const m of svg.querySelectorAll(".fs-source, .fs-port-in, .fs-port-out, .fs-handle")) items.push({ kind: "mark", name: m.getAttribute("class"), owner: m.closest("[data-block]")?.dataset.block ?? null, ...box(m) });
  const segments = [];
  const add = (path, name, energy) => {
    const n = path.getAttribute("d").match(/-?[\d.]+(?:e-?\d+)?/g).map(Number), T = path.getScreenCTM(), pts = [];
    for (let i = 0; i < n.length; i += 2) pts.push(new DOMPoint(n[i], n[i + 1]).matrixTransform(T).matrixTransform(inv));
    for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) > 0.01) segments.push({ name, energy, ax: pts[i - 1].x, ay: pts[i - 1].y, bx: pts[i].x, by: pts[i].y });
  };
  for (const s of svg.querySelectorAll("[data-stream]")) add(s.querySelector(".fs-line"), s.dataset.stream, false);
  for (const q of svg.querySelectorAll("[data-qstub]")) add(q.querySelector(".fs-q"), q.dataset.qstub, true);
  const w = svg.closest(".fs-wrap");
  const v = w.getBoundingClientRect(), seen = [...svg.querySelectorAll("text, .fs-shape, .fs-source, .fs-handle, .fs-line")].map(e => e.getBoundingClientRect());
  const cut = seen.filter(r => r.left < v.left || r.right > v.right || r.top < v.top || r.bottom > v.bottom).length;
  return { items, segments, cut, view: { w: w.clientWidth, h: w.clientHeight, sw: w.scrollWidth, sh: w.scrollHeight }, zoom: 1 / inv.a };
});
const ends = new Map(JSON.parse(project).flowsheet.streams.map(s => [s.id, [s.from.split(".")[0], s.to.split(".")[0]]]));
const hit = (a, b, m = 0) => a.x0 < b.x1 - m && b.x0 < a.x1 - m && a.y0 < b.y1 - m && b.y0 < a.y1 - m;
// a line against a box (Liang-Barsky)
const cuts = (s, r) => {
  let t0 = 0, t1 = 1; const dx = s.bx - s.ax, dy = s.by - s.ay;
  for (const [p, q] of [[-dx, s.ax - r.x0], [dx, r.x1 - s.ax], [-dy, s.ay - r.y0], [dy, r.y1 - s.ay]]) {
    if (p === 0) { if (q <= 0) return false; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t0 < t1;
};
const { items, segments, view, cut, zoom } = drawing;
const say = i => `${i.kind} "${i.name}"`;
for (let i = 0; i < items.length; i++) for (let k = i + 1; k < items.length; k++) {
  const a = items[i], b = items[k];
  if (a.kind === "mark" && b.kind === "mark") continue;                      // ports sit on their line's ends
  if (a.kind !== "label" && b.kind !== "label" && (a.kind === "mark" || b.kind === "mark")) continue;   // and on their unit
  if (hit(a, b)) problems.push(`${say(a)} overlaps ${say(b)}`);
}
for (const s of segments) for (const r of items) {
  if (r.kind === "mark") continue;
  if (r.kind === "unit" && (s.energy ? s.name === r.name : ends.get(s.name).includes(r.name))) {
    if (!s.energy && cuts(s, { x0: r.x0 + 3, y0: r.y0 + 3, x1: r.x1 - 3, y1: r.y1 - 3 })) problems.push(`stream ${s.name} runs through its own ${r.name}`);
    continue;
  }
  if (cuts(s, r)) problems.push(`line ${s.name} crosses ${say(r)}`);
}
// lines of different streams: count the crossings, and report lines that run on or right beside each other
const crossings = [];
for (let i = 0; i < segments.length; i++) for (let k = i + 1; k < segments.length; k++) {
  const a = segments[i], b = segments[k];
  if (a.name === b.name) continue;
  const d = (px, py, s) => (s.bx - s.ax) * (py - s.ay) - (s.by - s.ay) * (px - s.ax);
  if (d(a.ax, a.ay, b) * d(a.bx, a.by, b) < 0 && d(b.ax, b.ay, a) * d(b.bx, b.by, a) < 0) crossings.push(`${a.name} x ${b.name}`);
  const A = { x0: Math.min(a.ax, a.bx) - 2, x1: Math.max(a.ax, a.bx) + 2, y0: Math.min(a.ay, a.by) - 2, y1: Math.max(a.ay, a.by) + 2 };
  const B = { x0: Math.min(b.ax, b.bx) - 2, x1: Math.max(b.ax, b.bx) + 2, y0: Math.min(b.ay, b.by) - 2, y1: Math.max(b.ay, b.by) + 2 };
  const vertical = s => Math.abs(s.ax - s.bx) < 0.01;
  if (hit(A, B) && vertical(a) === vertical(b)) problems.push(`lines ${a.name} and ${b.name} run on each other`);
}
console.log(`${items.filter(i => i.kind === "unit").length} units, ${items.filter(i => i.kind === "label").length} labels, ${segments.length} line pieces; crossings: ${crossings.length} (${crossings.join(", ")})`);
console.log(`drawing ${view.sw} x ${view.sh} in a view of ${view.w} x ${view.h}, zoom ${zoom.toFixed(3)}: a unit name is ${(12 * zoom * 880 / WIDTH).toFixed(1)} px high in a picture 880 px wide`);
if (cut) problems.push(`${cut} parts of the drawing are cut off by the canvas`);

// ---- the numbers the workbench shows, against the unchanged request solved by the engine (not the workbench)
const shown = await page.evaluate(() => {
  wb.tab?.("table");
  const t = document.querySelector(".fs-tables table") ?? [...document.querySelectorAll("table")].find(x => x.offsetParent);
  const rows = t ? [...t.rows].map(r => [...r.cells].map(c => c.textContent)) : [];
  return rows;
});
await page.evaluate(() => wb.tab?.("plot"));
const { outcome, value: ref } = run(JSON.parse(readFileSync(join(here, "hda-plant.request.json"), "utf8")));
if (outcome !== "ok") throw new Error(`the request itself: ${outcome}`);
const streams = JSON.parse(project).flowsheet.streams, row = name => shown.find(r => r[0] === name);
let worst = 0;
for (const [name, of] of [["Temperature", s => s.T_K - 273.15], ["Pressure", s => s.P_kPa], ["Molar flow", s => s.F_kmol_h]]) streams.forEach(s => {
  const k = row("Stream").indexOf(s.label ?? s.id), a = Number(row(name)[k]), b = of(ref.streams[s.id]), d = Math.abs(a - b) / Math.max(Math.abs(b), 1);
  worst = Math.max(worst, d);
  if (!(d < 1e-4)) problems.push(`${name} of stream ${s.id}: the workbench shows ${a}, the request gives ${b}`);
});
console.log(`T, P and flow of ${streams.length} streams against the request: largest relative difference ${worst.toExponential(1)} (the table shows 5 figures)`);
const balance = await page.evaluate(() => [...document.querySelectorAll("tr")].filter(r => /^(Material|Energy) balance/.test(r.textContent)).map(r => [...r.cells].map(c => c.textContent)));
console.log(`balances shown: ${balance.map(b => b.join(" ")).join(", ")}`);
if (balance.find(b => b[0] === "Material balance")?.[1] !== "closed" || Math.abs(parseFloat(balance.find(b => b[0] === "Energy balance")?.[1])) !== 0) problems.push("the balances are not closed");
const at = (name, stream) => row(name)[row("Stream").indexOf(stream)];
console.log(`benzene product ${at("Flow Benzene", "Benzene")} kmol/h benzene, mole fraction ${at("Mole fraction Benzene", "Benzene")}; fuel gas ${at("Molar flow", "Fuel gas")} kmol/h; reactor outlet ${at("Temperature", "9")} °C`);
if (process.env.DEBUG) console.log(shown.slice(0,2).map(r => r.join(" | ")).join("\n"));
for (const p of problems) console.log(`PROBLEM ${p}`);
if (!problems.length || process.env.DEBUG) {
  // the window ends under the Results panel's balances
  const end = await page.getByText("Energy balance", { exact: true }).first().evaluate(e => (e.closest("tr") ?? e.parentElement).getBoundingClientRect().bottom + scrollY);
  await page.setViewportSize({ width: WIDTH, height: Math.ceil(end) + 6 });
  await page.mouse.move(0, 0);
  // the picture ends under the drawing: a first page shows the plant, and the results are checked above
  const bottom = await page.locator(".fs-wrap").evaluate(e => e.getBoundingClientRect().bottom);
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: WIDTH, height: Math.ceil(bottom) + 8 } });
  console.log(`Wrote ${out}`);
}
await browser.close();
process.exitCode = problems.length ? 1 : 0;
