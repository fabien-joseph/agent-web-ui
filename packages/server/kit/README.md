# Project knowledge base

Markdown sheets about the team's software projects, written by AI agents from the code and
reviewed by people, so that every Copilot CLI session starts with the context of the project it is
asked about. Created with the [Omniscient](https://github.com/fabien-joseph/omniscient) knowledge
kit; works with Copilot CLI alone.

## Use it

1. Clone this repository to `~/omniscient-knowledge`, and the projects' repositories under `~/dev`
   (or the `root` of `locations.yaml`). If your clones live elsewhere, copy
   `locations.local.example.yaml` to `locations.local.yaml` and set your paths: it is not committed.
2. Start Copilot CLI in this folder, with access to the projects:

   ```
   cd ~/omniscient-knowledge && copilot --add-dir ~/dev
   ```

   In Omniscient, open the conversation in this folder.

3. Ask about a project by its name: "In Orders, explain how returns work". The agent finds the
   project in the index of `AGENTS.md`, reads its sheet, then checks in the code.

## Add to it

| Command                        | What it does                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `/kb-explore <project>`        | First documentation of a project: `projects/<id>/overview.md`                            |
| `/kb-explore <project> <flow>` | One business flow, followed through the code: `projects/<id>/flows/<flow>.md`            |
| `/kb-update [project]`         | Proposes updates after code changes or what a conversation taught; writes once you agree |
| `/kb-review <branch>`          | Checks a `kb/` branch against the code, in a new session, ideally with another model     |
| `/kb-ingest <folder>`          | Adds a reference document put in `<folder>/original/`                                    |
| `/kb-index`                    | Rebuilds the index in `AGENTS.md` and `system-map.md`                                    |

Every change is made on a `kb/…` branch and goes through a merge request; a person merges it after
the review. Generated parts (the index, the system map) are never edited by hand: on a merge
conflict there, run `/kb-index` again.

## Layout

```
AGENTS.md                 rules and project index, loaded in every session
locations.yaml            where the projects' clones are (locations.local.yaml: your overrides)
system-map.md             who calls whom, generated
glossary.md               business terms shared by several projects
projects/<id>/            overview.md, flows/<flow>.md, glossary.md, references/
references/               documents shared by several projects; INDEX.md lists them
templates/                templates of the sheets
reviews/                  review reports
scripts/                  convert-reference.sh (PDF/Word to Markdown)
.github/skills/, agents/  the /kb-* commands and the kb-reviewer agent
```

## Rules

Every claim cites its source in the code; no secret or configuration value; English in every
committed file; sheets under ~400 lines. The details are in `AGENTS.md`.
