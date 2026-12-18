---
name: kb-explore
description: Explore a project's code and document it in the knowledge base, or one of its business flows. Use when the user says they cloned or pulled a new project, asks to explore, discover, document or map a project or a flow, or asks about a project the base has no sheet for.
---

Explore and document: $ARGUMENTS

The project is the one the user named (the first word, when called as `/kb-explore`); a business
flow, if they named one, comes after it. Its id is its folder name in `<root>`.

- **A project only** (a first exploration): the overview pass, then a flow pass for each of the
  project's main business flows, then its glossary if it has one.
- **A flow**: that flow's pass only.

Follow AGENTS.md, above all its conventions. Work pass by pass, and in each pass read what you
need, not everything: the user's Copilot credits are limited.

## 1. Prepare

1. Resolve the project's folder from `locations.yaml` and `locations.local.yaml` (AGENTS.md,
   Project locations). Stop and tell the user if you cannot read it.
2. Note its clone URL (`git -C <path> remote get-url origin`, empty if none) for `repo`, and its
   reference branch: the sheet's `reference_branch` if it exists, else the remote's default branch
   (`git -C <path> symbolic-ref --short refs/remotes/origin/HEAD`), else `main`. Run
   `git -C <path> rev-parse --short <reference_branch>`: this is `commit_read`. If the clone is on
   another branch or has local changes, tell the user: the sheet must describe the reference branch.
   Read files from that branch (`git -C <path> show <reference_branch>:<file>`) when they differ.
3. In the base, get ready to commit as AGENTS.md says (Writing to the base): on the project's
   `kb/` branch, or on the default branch when the Team rules say so.

## 2a. Overview pass (project only)

1. Read, in this order and only as far as needed: README, build files (`pom.xml`, `build.gradle`,
   `package.json`, `go.mod`…), the folder tree two or three levels deep, configuration files, then
   the entry points (controllers, consumers, jobs, `main`).
2. For every service the project calls or is called by, look for a folder of that name in `<root>`:
   if there is one, it is a project of the base, named by its id even if it has no sheet yet. Read
   no further than its README and the entry point the project uses.
3. Look for secrets committed in the project (configuration files, profiles, scripts): list each
   one in "Pitfalls" by file and key, never its value.
4. Write `projects/<id>/overview.md` from `templates/overview.md`, every section filled or marked
   "Not established". Keep its front matter complete: `summary` and `aliases` feed the index.
5. List every business flow you saw in "Business flows", most important first: what the project
   exists for before housekeeping (an order before a nightly purge).

## 2b. Main flows (project only)

Run the flow pass (2c) for each main flow, at most five, in the order of "Business flows". Skip a
flow when the overview already says all there is to say about it, as in a small project with a single
straight path: a flow sheet earns its place with steps across several classes, states, branches,
errors or retries. Leave the other flows in the table, marked "Not documented yet".

## 2c. Flow pass

1. Read `projects/<id>/overview.md` first; if it does not exist, do the overview pass first.
2. Find the flow's trigger, then follow it step by step through the code to its outputs, including
   errors and retries. Cross into another project only as far as its entry point, and link its sheet.
3. Write `projects/<id>/flows/<flow>.md` from `templates/flow.md`, and add its line to the
   overview's "Business flows" table.

## 2d. Glossary (project only)

If the project uses business terms of its own that a newcomer would not know (at least three), write
`projects/<id>/glossary.md` in the format of the root `glossary.md`, each term with where it appears
in the code. A term shared with other projects goes in the root `glossary.md` instead.

## 3. Finish

1. Run `/kb-index` to refresh the index in AGENTS.md and `system-map.md`.
2. Check your own files: every technical claim has a source in the code, not only in a comment;
   every claim of safety names its mechanism; no secret or configuration value; under ~400 lines
   each; `status: draft`; `author` gives your model's real name, or `unknown`; `repo` and
   `reference_branch` filled in.
3. Commit as AGENTS.md says (Writing to the base), `docs(<id>): explore <project or flow>`. Tell
   the user what you wrote (each file in one line), which flows you left undocumented and why, what
   stays open, and that a review in a new conversation, with another model than yours, is the next
   step.
