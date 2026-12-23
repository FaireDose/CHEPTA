# 2026-12-22-08: Save and Download work inside a Claude page

Decided by the maintainer on 2026-12-22: fixed before version 0.7.

## The cause

The workbench in a Claude chat is a page in a sandboxed frame. Downloads that the page starts itself (`<a download>`,
`showSaveFilePicker`) are blocked without any error, so the file buttons did nothing while the status line said
"Saved ...".

## What was built

- `src/ui/save-file.js`, the one route of every file button. In a page with `window.claude.use`, it uses Claude's
  download function (runtime contract 0.2.111, cited in the module's header); everywhere else the browser's download
  as before. Claude is asked once, when the workbench mounts.
- A status never says "Saved" unless the browser's download started (outside Claude) or Claude answered "saved".
  Where Claude cannot save, it says so and names what works: Copy, or the workbench in a browser.
- The AI instructions and the skill ask the assistant to declare `downloads: true` when it makes the page.

## Tested

- `test/save-file.test.js`, with a fake of Claude's function: available, `null`, a failed question, no answer, every
  rejection code and an unknown one, no `window.claude`, and the extension of every file name.
- `scripts/check-save-in-frame.mjs` (by hand, not in `npm test`): the built workbench in Chromium inside
  `<iframe sandbox="allow-scripts">` with a stub of Claude's function, and in a normal page without it.
- No engine file changed. No result changed.

## Not tested

A real Claude chat. The stub follows the contract as read; the real function and its confirmation dialog were not seen.
The PNG is drawn first and handed to Claude a moment after the click, not inside the click itself.

## A person must check

In a Claude chat, with a page that declares `downloads: true` and loads this version (the release, not 0.6.4):
File > Save, Download Excel, Download CSV, SVG and PNG each ask to confirm and give the file; "no" says "Not saved.".
The pinned version in the CDN links changes with the release; until then pages there load 0.6.4, without this.
