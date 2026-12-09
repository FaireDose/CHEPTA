# The README navigation map and the registration of the three skills

**2026-12-09 · the CHEPTA engine coordinator, on the maintainer's brief of 2026-12-08 (section 1: "a release
deliverable").** Docs and packaging only.

## What was done

- **Root README, near the top:** the maintainer's diagram (Mermaid, as given) and, under it, a short task directory
  with one repository-relative link per reader's question.
- **docs/README.md, the maintained directory:** it links the map, adds a table "Skills for agents, by task", and states
  the distinction: the directory is for finding things, the decision record is the authority, and the skill or guide
  holds the instruction.
- **The worker route:** AGENTS.md "Working in the repository", CLAUDE.md's routing paragraph, and the "Starting a
  worker" template in docs/HANDOVER.md name the skill for each kind of task and link the map.
- **The technical guides:** DATA_RULES.md (top) and METHOD_SELECTION.md (top) point to the skill that applies them.
- **Distribution:**
  - `.claude-plugin/marketplace.json` lists all five skills.
  - `pages.yml` zips the three new skills for the website.
  - `ai/README.md` lists them, with download links.
  - The contributor skill points to them.
  - `publish.yml` already attaches every `ai/skills/*` folder to a release, and was not changed.

## How it was checked

- **Links.** Every repository-relative link in the changed files resolves on this branch.
- **Rendering.** The README's Mermaid block was checked as rendered by GitHub on the branch.
- **Tests.** `node --test test/ai-instructions.test.js` passes.

## How this branch is built, and the merge order

This branch is `main` with these merged in: PR 294 (scope record), PR 295 (the shared skill), PR 297 (the fitting
skill) and PR 299 (the simulator skill). It adds its own commit on top. With them, every link resolves, and the
HANDOVER worker template (renumbered by PR 294) can name the skills.

- **Merge order:** merge PRs 294, 295, 297 and 299 first. This pull request is then reduced to its own changes.
- **If it is merged alone:** it brings those four pull requests in unchanged.

**Links added by this branch:**

- the skills now link to each other (the skill pull requests named one another by path only);
- the simulator skill's reference to section 5 of decision 2026-12-09-01 is now a link.
