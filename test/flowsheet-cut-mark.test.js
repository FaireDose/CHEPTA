// The recycle (tear stream) cut mark on the flowsheet drawing (src/ui/flowsheet-view.js; decision 2026-12-23-02).
// Geometry and styles only: no thermodynamics here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { route, labelSpot, labelBox, cutSpot, cutPaths } from "../src/ui/flowsheet-view.js";

const right = [1, 0], down = [0, 1];
const src = f => readFileSync(new URL(`../src/ui/${f}`, import.meta.url), "utf8");
const inside = (c, b) => c.x > b.x0 && c.x < b.x1 && c.y > b.y0 && c.y < b.y1;

test("the mark is at the middle of the longest straight run, and turned on a vertical one", () => {
  const flat = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 30 }, { x: 220, y: 30 }, { x: 220, y: 40 }];
  assert.deepEqual(cutSpot(flat), { x: 120, y: 30, vertical: false, scale: 1, run: 3 });
  const steep = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 200 }, { x: 60, y: 200 }];
  assert.deepEqual(cutSpot(steep), { x: 30, y: 100, vertical: true, scale: 1, run: 2 });
});

test("the mark keeps clear of the stream's name and of a crossing line, and stays on the longest run", () => {
  const pts = route({ x: 500, y: 100, dir: down }, { x: 100, y: 100 });   // a recycle along the bottom
  const name = labelBox(labelSpot(pts), "Toluene recycle"), c = cutSpot(pts, { boxes: [name] });
  assert.equal(c.y, 186);
  assert.equal(c.run, 3);
  assert.ok(c.x + 6 < name.x0 || c.x - 6 > name.x1, `${c.x} is under the name ${name.x0}..${name.x1}`);
  const crossing = [{ x: c.x, y: 0 }, { x: c.x, y: 400 }];
  const d = cutSpot(pts, { boxes: [name], lines: [crossing] });
  assert.ok(Math.abs(d.x - c.x) > 7 && d.run === 3);
  assert.ok(!inside(d, name));
});

test("a short stream gets a smaller mark that stays clear of its ports and arrowhead", () => {
  const pts = [{ x: 0, y: 0 }, { x: 32, y: 0 }];
  const c = cutSpot(pts);
  assert.ok(c.scale < 1);
  assert.ok(c.x - 6 * c.scale >= 6 && c.x + 6 * c.scale <= 32 - 16, JSON.stringify(c));
  assert.ok(cutSpot([{ x: 0, y: 0 }, { x: 10, y: 0 }]), "still marked where nothing is clear");
});

test("the line has a real gap with one stroke at each side of it; it ends where it did, so the arrowhead stays", () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }], c = cutSpot(pts);
  const p = cutPaths(pts, c);
  const gap = /^M0 0 L([\d.]+) 0 M([\d.]+) 0 L100 0$/.exec(p.line);
  assert.ok(gap, p.line);
  assert.equal(Number(gap[2]) - Number(gap[1]), 7);
  assert.equal(p.strokes.match(/M/g).length, 2);
  // the same "/" whichever way the stream runs
  const back = [{ x: 100, y: 0 }, { x: 0, y: 0 }];
  assert.equal(cutPaths(back, cutSpot(back)).strokes.split(" M").length, 2);
  assert.match(cutPaths(back, cutSpot(back)).strokes, /^M(\S+) 6 L(\S+) -6 /);
});

test("only a tear stream is marked; no stream is dashed for being one; the click line has no gap", () => {
  const view = src("flowsheet-view.js"), styles = src("app-styles.js");
  assert.match(view, /if \(s\.tear\) \{\s*obstacles/);
  assert.match(view, /class: "fs-hit" \}\), svgEl\("path", \{ d: cut\?\.line \?\? d, class: "fs-line"/);
  assert.match(view, /svgEl\("path", \{ d, class: "fs-hit" \}\), svgEl\("path", \{ d: cut/);
  assert.doesNotMatch(styles, /is-tear[^{]*\{[^}]*dasharray/);
  assert.match(styles, /\.fs-stream\.is-sel \.fs-cut\{/);
  assert.match(styles, /\.fs-stream\.is-broken \.fs-cut\{/);
});
