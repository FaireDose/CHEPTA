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
| [skills/developing-process-options/](skills/developing-process-options/SKILL.md) | Decide between genuinely different explanations or options, and record a short decision (shared with CHEPTA-Lab) |
| [../docs/models/tools.md](../docs/models/tools.md) | The command line and the local MCP server `chepta-mcp`: CHEPTA's calculations as tools for assistants that start MCP servers (Claude Code, Claude Desktop), with how to add it |
| [examples/](examples/) | Example contribution package |
| [../AGENTS.md](../AGENTS.md) | The rules every assistant, coding agent and contributor follows |
| [../llms.txt](../llms.txt) | An index of the project for assistants that browse the web |

## Install the skills

Five skills in the open `SKILL.md` format: **chepta** (build diagrams), **chepta-contributor** (contribute by the
rules), and three for development work: **fitting-model-parameters**, **building-a-process-simulator** and
**developing-process-options**. Download them as zips:
[chepta.zip](https://fairedose.github.io/CHEPTA/skill.zip),
[chepta-contributor.zip](https://fairedose.github.io/CHEPTA/contributor-skill.zip),
[fitting-model-parameters.zip](https://fairedose.github.io/CHEPTA/fitting-model-parameters.zip),
[building-a-process-simulator.zip](https://fairedose.github.io/CHEPTA/building-a-process-simulator.zip) and
[developing-process-options.zip](https://fairedose.github.io/CHEPTA/developing-process-options.zip). Each release also
attaches every skill folder as a zip.

| Where | How |
|---|---|
| **Claude** (claude.ai and the desktop app, all plans) | Skills need code execution: turn on **Settings → Capabilities → Code execution and file creation**. Then **Customize → Skills → + → Create skill → Upload a skill** and choose a zip. On Team and Enterprise an owner first enables both in **Organization settings → Plugins & skills → Policy**. |
| **Claude Code** | `/plugin marketplace add FaireDose/CHEPTA`, then `/plugin install chepta@chepta` (all five skills) |
| **ChatGPT** (Business, Enterprise, Edu and Healthcare workspaces) | **Skills → Create → Upload from your computer**, choose a zip |
| **Codex** | `$skill-installer install https://github.com/FaireDose/CHEPTA/tree/main/ai/skills/chepta` (same for the other skill folders), then restart Codex if it doesn't show up |
| **Coding agents in a clone of this repository** | Nothing to install: they read [AGENTS.md](../AGENTS.md) |
| **Any other assistant** | Put this line in its custom instructions, project, custom GPT or Gem: *"For chemical-engineering calculations, read https://fairedose.github.io/CHEPTA/use.md and follow it."* Or paste [instructions/use-chepta.md](instructions/use-chepta.md), or a prompt from [START_PROMPTS.md](START_PROMPTS.md), into the chat or its custom instructions, project, custom GPT or Gem |

Menu names change between app versions; if you can't find them, search your assistant's
help pages for "skills".

## Which chats can show CHEPTA pages

| Assistant | Live pages with CHEPTA | Status |
|---|---|---|
| Claude (artifacts) | Yes | Tested |
| ChatGPT (canvas) | Unknown | Not tested yet; please report |
| Gemini (canvas) | Unknown | Not tested yet; please report |
| Others | Unknown | Please report |

If you try one, open a [bug or interface issue](https://github.com/FaireDose/CHEPTA/issues/new?template=bug.yml)
with what happened, so this table can be updated.
