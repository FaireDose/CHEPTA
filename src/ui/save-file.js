/**
 * Saving a file from the workbench: the one route of every file button (project, Excel, CSV, SVG, PNG, reactions,
 * My data).
 *
 * A page shown inside a Claude chat (an "artifact") runs in a sandboxed frame where the downloads a page starts itself
 * (`<a download>`, `showSaveFilePicker`) are blocked without any error. Claude gives such pages a download function of
 * its own. Its contract (runtime contract 0.2.111, read on 2026-12-22):
 *  - `await window.claude?.use?.("downloads")` gives an object, or `null`: not available in this view (not declared,
 *    not granted, or viewed by an outsider). `null` never comes in the page's first run and can take 60 seconds or
 *    more, so it is asked once, when the workbench mounts, and a click never waits for it;
 *  - `await d.save({ filename, data })`, data a string, Blob, ArrayBuffer or view (an ArrayBuffer is transferred, so a
 *    Blob is passed); called directly from the click, as the viewer usually sees a confirmation; resolves
 *    `{ status: "saved" }`;
 *  - it rejects with `{ code, message }`; the codes are those of `failureText` below, an unknown one is `unavailable`;
 *  - the allowed extensions include `ALLOWED_EXTENSIONS`.
 * The page must declare the capability `downloads: true` when it is made (ai/skills/chepta/SKILL.md).
 *
 * In every other page nothing differs from before: a Blob link, started at once. A status never says "Saved" unless
 * the file was handed over (there) or Claude answered "saved".
 */

export const ALLOWED_EXTENSIONS = ["json", "csv", "xlsx", "svg", "png", "html", "txt", "md"];
export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const WORKBENCH_URL = "https://fairedose.github.io/CHEPTA/";

// one question to Claude per page: keyed by window.claude
const asked = new WeakMap();

/** Is this page one Claude can give a download function to? */
export const inClaudePage = () => typeof window !== "undefined" && typeof window.claude?.use === "function";

/**
 * Ask Claude for its download function, once; the workbench calls this when it mounts. Returns null outside a Claude
 * page, else `{ downloads, answered }`: `downloads` is undefined until Claude answers, then its object or null.
 */
export function prepareDownloads() {
  if (!inClaudePage()) return null;
  const claude = window.claude;
  let entry = asked.get(claude);
  if (!entry) {
    entry = { downloads: undefined };
    asked.set(claude, entry);
    let answer;
    try { answer = Promise.resolve(claude.use("downloads")); } catch { answer = Promise.resolve(null); }
    entry.answered = answer.then(d => { entry.downloads = d ?? null; }, () => { entry.downloads = null; });
  }
  return entry;
}

/** The sentence for a page that cannot download files; `instead` names what works ("use Copy CSV"). */
export function noDownloadText(instead) {
  return `This page cannot download files: ${instead ? `${instead}, or ` : ""}open ${WORKBENCH_URL} and paste the project's text (File > Copy) under File to download there.`;
}

/** The sentence for a rejection of Claude's save. */
export function failureText(code, filename, instead) {
  const use = instead ? ` You can also ${instead}.` : "";
  switch (code) {
    case "declined": return "Not saved.";
    case "rate_limited": return `Not saved: Claude is still asking about a file, or there were too many. Try again in a moment.`;
    case "too_large": return `Not saved: ${filename} is too large for Claude to save.${use}`;
    case "rejected_extension":
    case "extension_not_enabled": return `Not saved: Claude does not allow this kind of file (${filename}).${use}`;
    case "bad_request": return `Not saved: Claude did not accept the request for ${filename}.${use}`;
    case "host_unavailable": return `Not saved: this app cannot save files. Open the page in a browser or on a computer.${use}`;
    default: return `Not saved. ${noDownloadText(instead)}`;
  }
}

/** The browser's own download: a Blob link. */
function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.style.display = "none";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Save a file. Outside Claude it happens before the function returns; in a Claude page the call to Claude is made
 * before it returns (so it belongs to the click) and the answer comes later.
 * @param {object} o
 * @param {Blob|Uint8Array|string} o.data
 * @param {string} o.filename
 * @param {string} [o.type]     the MIME type, for data that is not a Blob
 * @param {(text: string) => void} [o.say]  writes the status (set with textContent by the caller)
 * @param {string} [o.saved]    said after a download the browser started (today's text)
 * @param {string} [o.done]     said after Claude answered "saved"
 * @param {string} [o.instead]  what works where Claude cannot save ("use Copy CSV")
 * @returns {Promise<{status: "saved"|"downloaded"|"declined"|"failed", code?: string}>}
 * Outside Claude an error of the browser is thrown at once, for the caller's own message.
 */
export function saveFile({ data, filename, type = "application/octet-stream", say = () => {}, saved = `Saved ${filename}.`, done = `Saved ${filename}.`, instead = "" }) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const entry = prepareDownloads();
  if (!entry) {
    download(blob, filename);
    say(saved);
    return Promise.resolve({ status: "downloaded" });
  }
  const fail = code => {
    say(failureText(code, filename, instead));
    return { status: code === "declined" ? "declined" : "failed", code };
  };
  if (entry.downloads === undefined) {
    say(`Not saved yet: Claude has not said whether this page may save files. Try again in a moment${instead ? `, or ${instead}` : ""}.`);
    return Promise.resolve({ status: "failed", code: "not_answered" });
  }
  if (entry.downloads === null) {
    say(noDownloadText(instead));
    return Promise.resolve({ status: "failed", code: "unavailable" });
  }
  say(`Waiting for Claude to save ${filename}…`);
  let answer;
  try { answer = entry.downloads.save({ filename, data: blob }); } catch (e) { answer = Promise.reject(e); }
  return Promise.resolve(answer).then(
    r => { if (r?.status !== "saved") return fail("unavailable"); say(done); return { status: "saved" }; },
    e => fail(e?.code ?? "unavailable"));
}
