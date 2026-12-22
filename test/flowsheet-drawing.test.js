// The flowsheet drawing's routes and label places (src/ui/flowsheet-view.js; decision 2026-12-22-05), and the project of
// the README's picture against the request it was made from. Geometry and documents only: no thermodynamics here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { route, labelSpot, lineExtent } from "../src/ui/flowsheet-view.js";
import { readProject } from "../src/index.js";

const right = [1, 0], up = [0, -1], down = [0, 1];

test("a recycle that leaves clearly higher than it returns goes over the top; the others along the bottom", () => {
  const ys = (s, e) => route(s, e).map(p => p.y);
  const gas = ys({ x: 800, y: 50, dir: right }, { x: 100, y: 120 });
  assert.equal(Math.min(...gas), -20);
  assert.equal(Math.max(...gas), 120);
  const level = ys({ x: 800, y: 100, dir: right }, { x: 100, y: 108 });
  assert.equal(Math.max(...level), 178);
  assert.equal(Math.min(...level), 100);
  // the bottoms of a column that stands higher than the target still leave downwards
  assert.equal(Math.max(...ys({ x: 800, y: 50, dir: down }, { x: 100, y: 300 })), 370);
});

test("a vapour that leaves at the top and goes back does not run down through its own vessel", () => {
  const pts = route({ x: 500, y: 164, dir: up }, { x: 100, y: 200 });
  assert.ok(pts.every(p => p.x !== 500 || p.y <= 164), JSON.stringify(pts));
});

test("an end straight above a vessel's top outlet is reached by a straight line", () => {
  assert.deepEqual(route({ x: 500, y: 164, dir: up }, { x: 500, y: 60 }).map(p => [p.x, p.y]), [[500, 164], [500, 60]]);
  assert.deepEqual(route({ x: 500, y: 164, dir: down }, { x: 510, y: 260 }).map(p => [p.x, p.y]), [[500, 164], [500, 260], [510, 260]]);
});

test("a stream's name stands over the middle of a straight run, clear of the port marks, and beside a vertical one", () => {
  const flat = labelSpot(route({ x: 0, y: 0, dir: right }, { x: 40, y: 0 }));
  assert.deepEqual(flat, { x: 20, y: -8, anchor: "middle" });
  const steep = labelSpot(route({ x: 0, y: 0, dir: right }, { x: 60, y: 200 }));
  assert.deepEqual(steep, { x: 36, y: 104, anchor: "start" });
});

const at = "../docs/images/hda-plant/";
const read = f => JSON.parse(readFileSync(new URL(at + f, import.meta.url), "utf8"));

test("the view holds the lines of a recycle from a column's bottoms, which run lower than the blocks", () => {
  const fs = read("hda-plant.chepta.json").flowsheet, ext = lineExtent(fs);
  assert.ok(ext.max > Math.max(...fs.blocks.map(b => b.y)) + 120);
  assert.equal(lineExtent({ blocks: [], streams: [] }), null);
});

test("the README picture's project is the request, with positions, names and hidden duties only", () => {
  const project = read("hda-plant.chepta.json"), req = read("hda-plant.request.json").input.flowsheet;
  readProject(project);
  const plain = fs => {
    const c = structuredClone(fs);
    for (const o of [...c.blocks, ...c.streams]) { delete o.x; delete o.y; delete o.label; if (o.energy === false) delete o.energy; }
    c.streams.sort((a, b) => (a.id < b.id ? -1 : 1));
    return c;
  };
  assert.deepEqual(plain(project.flowsheet), plain(req));
  // a splitter's fractions belong to its outlets in their order: that order must be the request's
  const outlets = (fs, id) => fs.streams.filter(s => s.from.split(".")[0] === id).map(s => s.id);
  for (const b of req.blocks) assert.deepEqual(outlets(project.flowsheet, b.id), outlets(req, b.id), b.id);
});
