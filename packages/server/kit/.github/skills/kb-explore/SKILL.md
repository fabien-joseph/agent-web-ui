---
name: kb-explore
description: Explore a project's code and document it in the knowledge base, or one of its business flows. Use when the user says they cloned or pulled a new project, asks to explore, discover, document or map a project or a flow, or asks about a project the base has no sheet for.
---

Explore and document: $ARGUMENTS

The project is the one the user named (the first word, when called as `/kb-explore`); a business
flow, if they named one, comes after it. Its id is its folder name in `<root>`. With a project only,
write or refresh `projects/<id>/overview.md`. With a flow, write `projects/<id>/flows/<flow>.md`.
Follow AGENTS.md, above all its conventions. Work in short passes: the user's Copilot credits are
limited, so read what you need, not everything.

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
5. List the business flows you saw in "Business flows" without sheets yet, and ask the user which
   ones to document next.

## 2b. Flow pass (project and flow)

1. Read `projects/<id>/overview.md` first; if it does not exist, do the overview pass first.
2. Find the flow's trigger, then follow it step by step through the code to its outputs, including
   errors and retries. Cross into another project only as far as its entry point, and link its sheet.
3. Write `projects/<id>/flows/<flow>.md` from `templates/flow.md`, and add its line to the
   overview's "Business flows" table.

## 3. Finish

1. Run `/kb-index` to refresh the index in AGENTS.md and `system-map.md`.
2. Check your own files: every technical claim has a source in the code, not only in a comment;
   every claim of safety names its mechanism; no secret or configuration value; under ~400 lines
   each; `status: draft`; `author` gives your model's real name, or `unknown`; `repo` and
   `reference_branch` filled in.
3. Commit on the `kb/` branch (`docs(<id>): explore <project or flow>`). Tell the user what you
   wrote, what stays open, and that the next step is a review in a new session:
   `/kb-review <branch>`, with another model picked explicitly, not "Auto".
