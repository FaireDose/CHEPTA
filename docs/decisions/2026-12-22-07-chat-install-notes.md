# 2026-12-22-07: a short first page, and installation notes for Claude and ChatGPT

Asked by the maintainer on 2026-12-22, before version 0.7.

## Decided by the maintainer

- The README is the mirror into CHEPTA: crisp, clear links, only important information. Code, web-page examples, the table
  of checks and the question table leave it. Nothing is lost: they are now in [USE_FROM_CODE.md](../USE_FROM_CODE.md),
  [VALIDATION.md](../VALIDATION.md) and the documentation directory's ["Start here"](../README.md).
- Good installation notes for Claude and ChatGPT before 0.7.

## What the products allow (help pages read on 2026-12-22)

| Question | Answer | Source |
|---|---|---|
| Skills in Claude | All plans, Free too, with code execution on; upload a zip | [Use skills in Claude](https://support.claude.com/en/articles/12512180-use-skills-in-claude) |
| May a Claude page load CHEPTA? | Yes, scripts from jsDelivr's `/npm/` are allowed | [Claude Code: artifacts](https://code.claude.com/docs/en/artifacts), [allowed hosts](https://code.claude.com/docs/en/network-config#third-party-hosts-for-artifact-fonts-and-libraries) |
| Skills in ChatGPT | Business, Enterprise, Healthcare and Edu; Free, Go, Plus and Pro are not named | [Skills in ChatGPT](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) |
| Custom GPTs | Retired on 2026-12-11; a project is OpenAI's suggested replacement for instructions and files | [Retirement FAQ](https://help.openai.com/en/articles/20001519-custom-gpt-retirement-and-migration-faq) |
| Custom MCP servers in ChatGPT | Business, Enterprise and Edu, on the web | [Custom MCP servers](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) |
| Custom connectors in Claude | All plans (Free: one); the server must be reachable over the internet | [Custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) |

## Recommendation

The skill with a Claude page is the easy way: it embeds the real workbench, works on every Claude plan and needs no server.
A hosted CHEPTA connector could show the workbench in both products, but someone must run and pay for a server. That is
new scope and is not started.

## Checked, and not checked

- The skill's flowsheet page (chepta 0.6.4) was opened in Chromium with a policy that allows scripts only from jsDelivr's
  `/npm/` and no other network access: the workbench opens and solves, at 1100 and 390 px wide.
- Not clicked through: the menus in each plan. Not tested: whether ChatGPT shows the live workbench.
- Claude blocks downloads that a page starts by itself, so Save and Download Excel can do nothing there; the notes and the
  skill say to use Copy. Claude offers pages a download function of its own; using it is an open item.
