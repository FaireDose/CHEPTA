// The one route of every file button (src/ui/save-file.js): outside Claude the browser's download as before; inside a
// Claude page (a sandboxed frame that blocks a page's own downloads) Claude's download function, and never "Saved"
// when nobody knows. Claude's side is a fake of its contract (runtime 0.2.111, see the module's header). The browser
// check with a real sandboxed frame is scripts/check-save-in-frame.mjs.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { saveFile, prepareDownloads, ALLOWED_EXTENSIONS, WORKBENCH_URL } from "../src/ui/save-file.js";
import { saveText } from "../src/ui/app-views.js";
import { projectFileName } from "../src/ui/project.js";
import { userDataFileName } from "../src/ui/user-data-file.js";
import { exportFileName } from "../src/ui/diagram-export.js";

let clicks;
beforeEach(() => {
  clicks = [];
  globalThis.document = { body: { append() {} }, createElement: () => ({ style: {}, click() { clicks.push(this.download); }, remove() {} }) };
  globalThis.window = {};
});
afterEach(() => { delete globalThis.document; delete globalThis.window; });

const status = () => ({ textContent: "" });
/** A Claude page whose use("downloads") answers `answer` (a promise or a value). */
function claudePage(answer) {
  const calls = { use: 0 };
  globalThis.window = { claude: { use: name => { assert.equal(name, "downloads"); calls.use++; return Promise.resolve(answer); } } };
  return calls;
}
const fake = result => {
  const got = [];
  return { got, save: o => { got.push(o); return result(); } };
};

test("no window.claude: the browser's download at once, with the text of before", () => {
  const s = status();
  assert.equal(prepareDownloads(), null);
  saveText("a,b\n", "t.csv", "text/csv;charset=utf-8", s);
  assert.deepEqual(clicks, ["t.csv"], "started before the function returns");
  assert.equal(s.textContent, "Saved t.csv. If nothing was downloaded, the page does not allow downloads: use Copy CSV.");
});

test("Claude's function: asked once, called from the click with a Blob, the byte-order mark kept", async () => {
  const d = fake(() => Promise.resolve({ status: "saved" }));
  const calls = claudePage(d);
  await prepareDownloads().answered;
  const s = status();
  const done = saveText("T,°C\n", "t.csv", "text/csv;charset=utf-8", s);
  assert.equal(d.got.length, 1, "called before the function returns");
  assert.match(s.textContent, /^Waiting for Claude/);
  assert.equal((await done).status, "saved");
  assert.equal(s.textContent, "Saved t.csv.");
  assert.equal(d.got[0].filename, "t.csv");
  assert.ok(d.got[0].data instanceof Blob);
  assert.deepEqual([...new Uint8Array(await d.got[0].data.arrayBuffer())].slice(0, 3), [0xef, 0xbb, 0xbf]);
  await saveFile({ data: new Uint8Array([80, 75]), filename: "x.xlsx" });
  assert.equal(calls.use, 1);
  assert.deepEqual(clicks, [], "no blocked link is tried");
});

for (const [name, answer] of [["null", null], ["a failed question", Promise.reject(new Error("no"))]]) {
  test(`Claude answers ${name}: says the page cannot download, never "Saved"`, async () => {
    answer?.catch?.(() => {});
    claudePage(answer);
    await prepareDownloads().answered;
    const s = status();
    assert.equal((await saveText("x", "t.csv", "text/csv", s)).status, "failed");
    assert.equal(s.textContent, `This page cannot download files: use Copy CSV, or open ${WORKBENCH_URL} and paste the project's text (File > Copy) under File to download there.`);
    assert.doesNotMatch(s.textContent, /Saved/);
  });
}

test("Claude never answers: the click does not wait, and nothing is called Saved", async () => {
  claudePage(new Promise(() => {}));
  prepareDownloads();
  const s = status();
  const r = await saveFile({ data: "x", filename: "p.chepta.json", say: t => { s.textContent = t; }, instead: "use Copy" });
  assert.equal(r.code, "not_answered");
  assert.match(s.textContent, /^Not saved yet: .*use Copy\.$/);
});

const CODES = {
  declined: /^Not saved\.$/,
  rate_limited: /Try again in a moment/,
  too_large: /too large/,
  rejected_extension: /kind of file/,
  extension_not_enabled: /kind of file/,
  bad_request: /did not accept/,
  host_unavailable: /this app cannot save files\. Open the page in a browser or on a computer/,
  unavailable: /cannot download files/,
  not_granted: /cannot download files/,
  capability_disabled: /cannot download files/,
  capability_removed: /cannot download files/,
  transform_error: /cannot download files/,
  something_new: /cannot download files/,
};
for (const [code, text] of Object.entries(CODES)) {
  test(`Claude rejects with ${code}`, async () => {
    const d = fake(() => Promise.reject({ code, message: "m" }));
    claudePage(d);
    await prepareDownloads().answered;
    const s = status();
    const r = await saveText("x", "t.csv", "text/csv", s);
    assert.equal(r.status, code === "declined" ? "declined" : "failed");
    assert.match(s.textContent, text);
    assert.doesNotMatch(s.textContent, /Saved/);
    assert.equal(d.got.length, 1, "never retried");
  });
}

test("every file name the workbench can produce has an extension Claude allows", () => {
  const odd = ["", "My plant", "a.exe", "v1.2", "x.json", "¿/\\:*?<>|", "report.pdf.", "..", "y".repeat(300)];
  const names = ["chepta-workbench.html", "chepta-flowsheet-streams.csv", "chepta-flash-water-ethanol.csv", "chepta-water-isobars-T.csv", "water_x.y.package.json"];
  for (const t of odd) {
    const flow = (t || "flowsheet").replace(/[\\/:*?"<>|]+/g, "-");
    const diagram = exportFileName({ file: t, title: t });
    names.push(projectFileName({ title: t, components: [] }), userDataFileName(t), `${flow} - reactions.json`, `${flow}.xlsx`, `${flow} - concept model.xlsx`,
      diagram, diagram.replace(/\.xlsx$/, ".csv"), diagram.replace(/\.xlsx$/, ".svg"), diagram.replace(/\.xlsx$/, ".png"));
  }
  for (const n of names) assert.ok(ALLOWED_EXTENSIONS.includes(n.split(".").pop().toLowerCase()), n);
});

test("no view starts a download of its own: all go through save-file.js", () => {
  const dir = new URL("../src/ui/", import.meta.url);
  for (const f of readdirSync(dir)) {
    if (f === "save-file.js" || !f.endsWith(".js")) continue;
    assert.doesNotMatch(readFileSync(new URL(f, dir), "utf8"), /createObjectURL|href:[^\n]*download:|\.download\s*=/, f);
  }
});
