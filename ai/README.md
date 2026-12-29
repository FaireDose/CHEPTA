# CHEPTA for AI assistants

| File | What it is for |
|---|---|
| [START_PROMPTS.md](START_PROMPTS.md) | Copy-paste prompts: develop models and algorithms, shape the roadmap, review, add data |
| The workbench's **AI chat** panel | Opens a new chat with Claude, ChatGPT, Gemini or HuggingChat (open-weight models) that loads the workbench with your components, model and pressure, and asks for a short introduction (your own account; nothing is sent from the page); for Ollama, the workbench as a page to open in the browser and a message for the chat |
| [instructions/use-chepta.md](instructions/use-chepta.md) | Instructions any assistant can follow to build CHEPTA diagrams in a chat |
| [skills/chepta/](skills/chepta/SKILL.md) | The same, as a skill |
| [skills/chepta-contributor/](skills/chepta-contributor/SKILL.md) | Contribute by the project's rules, as a skill |
| [skills/fitting-model-parameters/](skills/fitting-model-parameters/SKILL.md) | Fit, refit or reject model parameters, and name the exact missing measurement |
| [skills/building-a-process-simulator/](skills/building-a-process-simulator/SKILL.md) | Diagnose a failing or suspect simulator result from its smallest failing operation, and say what a fix changes in engineering units |
| [skills/estimating-process-cost/](skills/estimating-process-cost/SKILL.md) | Estimate, check or explain the cost of a machine, a plant or a kilogram of product, and test a new price rule |
| [skills/developing-process-options/](skills/developing-process-options/SKILL.md) | Decide between genuinely different explanations or options, and record a short decision (shared with CHEPTA-Lab) |
| [../docs/models/tools.md](../docs/models/tools.md) | The command line and the local MCP server `chepta-mcp`: CHEPTA's calculations as tools for assistants that start MCP servers (Claude Code, Claude Desktop), with how to add it |
| [examples/](examples/) | Example contribution package |
| [../AGENTS.md](../AGENTS.md) | The rules every assistant, coding agent and contributor follows |
| [../llms.txt](../llms.txt) | An index of the project for assistants that browse the web |

## Install the skills

Step by step for Claude and ChatGPT, with the one-line way that needs no installation:
**<https://fairedose.github.io/CHEPTA/install>**. In short:

| Where | How |
|---|---|
| **No installation** (any chat that can show a web page) | Paste a prompt from [START_PROMPTS.md](START_PROMPTS.md#use-chepta). |
| **Claude** (web and desktop app, all plans, Free too) | Turn on **Settings → Capabilities → Code execution and file creation** (newer layout: **Create and edit files**). Then **Plugins → Add → Upload plugin** and choose `skill.zip`. If the sidebar still shows **Customize**: **Customize → Skills → + → Create skill → Upload a skill**. On Enterprise an owner first enables both under **Organization settings → Plugins & skills → Policy**. |
| **ChatGPT, Business, Enterprise, Edu, Healthcare** | **Plugins → Skills tab → Add → Upload from your computer**, choose `skill.zip`. An administrator may have to allow uploads. |
| **ChatGPT, Free, Go, Plus, Pro** | OpenAI does not list skills for these plans. Make a **project** and upload [use.md](https://fairedose.github.io/CHEPTA/use.md) to its files, and write in **Project settings**: *"For chemical-engineering calculations, follow the file use.md."* (Custom GPTs were retired on 11 December 2026.) |
| **Claude Code** | `/plugin marketplace add FaireDose/CHEPTA`, then `/plugin install chepta@chepta` (all six skills) |
| **Codex** | `$skill-installer install https://github.com/FaireDose/CHEPTA/tree/main/ai/skills/chepta` (same for the other skill folders), then restart Codex if it doesn't show up |
| **Coding agents in a clone of this repository** | Nothing to install: they read [AGENTS.md](../AGENTS.md) |
| **Any other assistant** | Put this line in its custom instructions, project or Gem: *"For chemical-engineering calculations, read https://fairedose.github.io/CHEPTA/use.md and follow it."* If it cannot open links, paste [instructions/use-chepta.md](instructions/use-chepta.md) instead. |

The menus were checked in the vendors' help pages on 2026-12-22, not clicked through in every plan
([sources](../docs/decisions/2026-12-22-07-chat-install-notes.md)). Menu names change between app versions; if you can't
find them, search your assistant's help pages for "skills".

The skills use the open `SKILL.md` format: **chepta** (build diagrams and flowsheets), **chepta-contributor**
(contribute by the rules), and four for development work: **fitting-model-parameters**,
**building-a-process-simulator**, **estimating-process-cost** and **developing-process-options**. Download them as zips:
[chepta (skill.zip)](https://fairedose.github.io/CHEPTA/skill.zip),
[contributor-skill.zip](https://fairedose.github.io/CHEPTA/contributor-skill.zip),
[fitting-model-parameters.zip](https://fairedose.github.io/CHEPTA/fitting-model-parameters.zip),
[building-a-process-simulator.zip](https://fairedose.github.io/CHEPTA/building-a-process-simulator.zip),
[estimating-process-cost.zip](https://fairedose.github.io/CHEPTA/estimating-process-cost.zip) and
[developing-process-options.zip](https://fairedose.github.io/CHEPTA/developing-process-options.zip). Each release also
attaches every skill folder as a zip.

## Which chats can show CHEPTA pages

| Assistant | Live CHEPTA page in the chat | Status |
|---|---|---|
| Claude (artifacts), all plans | Yes. Anthropic allows page scripts from `cdn.jsdelivr.net/npm/`, where CHEPTA is published | Tested |
| ChatGPT | OpenAI's help pages do not say whether a page in a chat, or a ChatGPT Site (Plus, Pro, Business, Enterprise), may load a library from another address | Not tested; please report |
| Gemini (canvas) | Unknown | Not tested; please report |
| Any chat that cannot show it | Open the [workbench](https://fairedose.github.io/CHEPTA/) in the browser; bring a project over with **File → Paste a project's text** | Works in any browser |

**Saving inside a Claude page.** From version 0.7, **File → Save** and the Download buttons work when the page declares
`downloads: true` (Claude may ask you to confirm). Where they cannot, the page says so: use **File → Copy** for the
project and **Copy CSV** for tables, then paste. For an Excel file, open the workbench in the browser, paste the
project's text and download it there.

If you try one, open a [bug or interface issue](https://github.com/FaireDose/CHEPTA/issues/new?template=bug.yml)
with what happened, so this table can be updated.
