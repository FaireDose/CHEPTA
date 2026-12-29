// A browser check, run by hand (not part of `npm test`): a solve that takes time, and the heating and cooling in the Results panel, in the built workbench.
//  1. while it solves: the time goes on and the place is named; the drawing is not made again; typing and focus stay; the numbers are not read out;
//  2. Stop, and the time limit typed on the Method page: "not finished", in words of the screen, and Solve starts again;
//  3. a page without workers: it stops by itself, and says so;
//  4. the Results panel beside the Energy page: the same heating and cooling, and lines that add up;
//  5. with --plant: the CO2 to methanol plant (over 3 minutes) to its end, past the 60 s at which the screen stopped before.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-solve-time-screen.mjs [--plant] [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2), plantOnly = args.includes("--plant"), shots = args.find(a => !a.startsWith("--")), dir = mkdtempSync(join(tmpdir(), "chepta-solve-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script");
const example = f => JSON.parse(read(`examples/${f}.chepta.json`)), browser = await chromium.launch();

/** A project from a saved request, its blocks set out in rows where the request has no drawing. */
function fromRequest(file) {
  const fs = JSON.parse(read(file)).input.flowsheet, p = example("heater-flash");
  fs.blocks.forEach((b, i) => { b.x ??= 120 + 130 * (i % 8); b.y ??= 100 + 130 * Math.floor(i / 8); });
  return { ...p, fugacity_project: 15, title: "", flowsheet: fs };
}
// Lab's column that looks for its purity for a long time (over 15 s here)
const LONG = () => { const p = fromRequest("validation/data/columns/lab-requests-main-415da41/R19-column-purity-always-exceeded.request.json"); return p; };

let n = 0;
async function open(project, { width = 1280, height = 860, scheme = "light", noWorker = false } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div>${noWorker ? "<script>delete window.Worker;</script>" : ""}<script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(project).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: shots ? 2 : 1 }), errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`).first(), says = async k => (await at(k).innerText()).replace(/\s+/g, " ");
  const shot = async (name, clip) => { if (shots) await page.screenshot({ path: join(shots, name), ...(clip ? { clip } : {}) }); };
  return { page, at, says, shot, close: async () => { assert.deepEqual(errors, []); await page.close(); } };
}
const seconds = t => { const m = /(?:(\d+) min)?\s*(?:(\d+) s)/.exec(t) ?? /(\d+) min/.exec(t); return 60 * Number(m[1] ?? 0) + Number(m[2] ?? 0); };
const number = t => Number(t.replace(/[,\s]|kW/g, "").replace("−", "-"));
/** The Results table: { Heating: "...", ... }. */
const results = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".fa-kv:not(.fa-heat-kv) tr")].map(r => [r.querySelector("th")?.textContent, r.querySelector("td")?.textContent])));

async function plant() {
  const { page, at, says, shot, close } = await open(fromRequest("validation/data/columns/lab-requests-0.6.3/plant-vl-boilup.request.json"), { width: 1440, height: 900 });
  const t0 = Date.now(), seen = new Set();
  await at("fs-solving").waitFor();
  while (Date.now() - t0 < 900000 && await page.locator('[data-fk="fs-solving"]').count()) {
    const now = await page.evaluate(() => document.querySelector('[data-fk="fs-solving-now"]')?.innerText.replace(/\s+/g, " ") ?? null);
    if (now) { seen.add(now); if (seen.size === 90) { console.log(now); await shot("plant-solving.png"); } }
    await page.waitForTimeout(1000);
  }
  const s = (Date.now() - t0) / 1000, r = await results(page);
  console.log(`The plant ended after ${s.toFixed(0)} s in the browser.`, JSON.stringify(r)); console.log([...seen].filter((_, i) => i % 20 === 0).join("\n"));
  await shot("plant-results.png");
  assert.ok(s > 60, "past the old limit"); assert.ok(r.Heating, "it has an answer");
  await at("tab-energy").click(); await at("energy-answer").waitFor({ timeout: 60000 });
  if (shots) await page.locator(".fa-heat").screenshot({ path: join(shots, "plant-energy.png") });
  console.log(await says("energy-answer")); await close();
}

async function whileSolving() {
  const { page, at, says, shot, close } = await open(LONG());
  await at("fs-solving").waitFor(); await page.waitForTimeout(2500);
  const line = await says("fs-solving"); assert.match(line, /Solving in the background… \d+ s .*unit /);
  await shot("1-while-it-solves.png", { x: 250, y: 130, width: 1030, height: 380 });
  // typing goes on: the field, its text and the focus stay, and the drawing is the same element
  await page.evaluate(() => { window.drawing = document.querySelector("svg.fs-canvas"); });
  const field = page.getByPlaceholder("Add: name, formula, CAS"); await field.focus(); await field.pressSequentially("12", { delay: 50 });
  const before = await page.evaluate(() => [document.activeElement.value, document.activeElement.dataset.fk]), t1 = seconds(await says("fs-solving-now"));
  await page.waitForTimeout(3200);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.value, document.activeElement.dataset.fk]), before);
  assert.ok(await page.evaluate(() => window.drawing === document.querySelector("svg.fs-canvas")), "the drawing is not made again");
  const t2 = seconds(await says("fs-solving-now")); assert.ok(t2 - t1 >= 2 && t2 - t1 <= 5, `${t1} s, then ${t2} s`);
  assert.equal(await at("fs-solving-now").getAttribute("aria-live"), "off"); assert.equal(await at("fs-solving").getAttribute("role"), "status");
  await at("fs-stop").click();
  const said = await says("fs-failure-stopped"); assert.match(said, /Not finished: you stopped the calculation.*It ran for \d+ s and was at: .*unit/); assert.doesNotMatch(said, /limits|solver\.|converge/);
  assert.equal(await page.locator('[data-fk="fs-solving"]').count(), 0);
  await shot("2-stopped.png", { x: 250, y: 130, width: 1030, height: 420 });
  await at("fs-solve").click(); await at("fs-solving").waitFor(); await at("fs-stop").click(); await at("fs-failure-stopped").waitFor();
  await at("fs-solve-again").click(); await at("fs-solving").waitFor(); await at("fs-stop").click(); await close();
}

async function typedLimit() {
  const p = LONG(); p.flowsheet.solver = { ...(p.flowsheet.solver ?? {}), timeLimit_s: 3 };
  const { page, at, says, shot, close } = await open(p);
  await at("fs-failure-time").waitFor();
  const said = await says("fs-failure-time"); assert.match(said, /Not finished: stopped at the time limit of 3 s/); assert.match(said, /field "Time limit" \(Method page/); assert.doesNotMatch(said, /limits\.time_ms|timeLimit_s|converge/);
  await shot("typed-limit.png");
  await at("fs-limit-open").click(); const box = page.locator("#" + await page.evaluate(() => [...document.querySelectorAll("label")].find(l => /Time limit/.test(l.textContent)).querySelector("input")?.id || [...document.querySelectorAll("label")].find(l => /Time limit/.test(l.textContent)).htmlFor));
  assert.equal(await box.inputValue(), "3"); await box.fill(""); await page.keyboard.press("Enter"); await at("fs-solving").waitFor();
  assert.equal(await page.evaluate(() => w.state.flowsheet.solver?.timeLimit_s ?? null), null); await at("fs-stop").click(); await close();
}

async function noWorker() {
  const p = LONG(); p.flowsheet.solver = { ...(p.flowsheet.solver ?? {}), timeLimit_s: 2 };
  const { page, at, says, close } = await open(p, { noWorker: true });
  assert.match(await says("fs-failure-time"), /stopped at the time limit of 2 s/); assert.equal(await page.locator('[data-fk="fs-stop"]').count(), 0);
  await at("fs-limit-open").click(); assert.match(await page.locator(".fa-field", { hasText: "Time limit" }).innerText(), /empty: 60 s on this page/); await close();
}

async function panel() {
  for (const [width, scheme] of [[1280, "light"], [1280, "dark"], [375, "light"]]) {
    const { page, at, says, shot, close } = await open(example("heat-targets-benzene-toluene"), { width, scheme });
    await at("fs-fold-heat").waitFor(); const r = await results(page);
    await at("fs-fold-heat").click(); await at("fs-fold-balance").click();
    assert.match(await says("fs-heat-rows"), /T1 reboiler .*T1 condenser .*Together 3,144 3,071/); assert.ok(!("Heat in" in r));
    const lines = await page.evaluate(() => [...document.querySelectorAll('[data-fk="fs-balance-rows"] td')].map(t => t.textContent)), v = lines.map(number);
    assert.ok(Math.abs(v.slice(0, -1).reduce((a, x) => a + x, 0) - v.at(-1)) <= 2, lines.join(" "));
    const [need, has] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(need <= has, `${width} px scrolls sideways`);
    if (width === 1280 && scheme === "light") { await at("fs-fold-heat").evaluate(e => e.scrollIntoView({ block: "center" })); await shot("3-results-panel.png", { x: 560, y: 0, width: 720, height: 860 }); } else if (shots) { await at("fs-heat-rows").scrollIntoViewIfNeeded(); await shot(`panel-${width}-${scheme}.png`); }
    await at("tab-energy").click(); await at("energy-answer").waitFor(); const e = await says("energy-answer");
    assert.equal(Number(/Heating ([\d,]+)/.exec(e)[1].replace(/,/g, "")), Math.round(number(r.Heating))); assert.equal(Number(/Cooling ([\d,]+)/.exec(e)[1].replace(/,/g, "")), Math.round(number(r.Cooling)));
    await close();
  }
}

const done = await Promise.allSettled(plantOnly ? [plant()] : [whileSolving(), typedLimit(), noWorker(), panel()]);
await browser.close();
const wrong = done.filter(d => d.status === "rejected"); for (const d of wrong) console.error(d.reason);
if (wrong.length) process.exit(1);
console.log("Every check passed.");
