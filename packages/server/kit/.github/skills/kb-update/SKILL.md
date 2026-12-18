---
name: kb-update
description: Bring a project's sheets in the knowledge base up to date with its code, and record what was learned in the current conversation. Use when a sheet may be stale or the user wants to save new knowledge.
disable-model-invocation: true
---

Update the knowledge base for: $ARGUMENTS

With no project given, use the project this conversation is about; ask if there are several.
Follow AGENTS.md, above all its conventions. Propose first, write only after the user agrees.

## 1. What changed in the code

1. Resolve the project's folder and reference branch (AGENTS.md, Project locations).
2. For `overview.md` and every sheet in `projects/<id>/flows/`, take its `commit_read` and run
   `git -C <path> log --oneline --stat <commit_read>..<reference_branch>`.
3. Match the changed files with the sources each sheet cites. Read the diff of the matching files
   only (`git -C <path> diff <commit_read>..<reference_branch> -- <files>`), and decide which
   statements are now wrong or incomplete.

## 2. What this conversation taught

List what the conversation established that the base does not hold yet: an explained flow, a
pitfall, an answer to an open question. Only what was checked in the code, with its sources.

## 3. Propose

Show the user one list: for each file, what you would change and why (a code change, or knowledge
from this conversation), and the new files you would create. Then stop and wait. Write nothing until
the user approves, and only what they approve.

## 4. Write

1. In the base, create the branch `kb/<id>-<yyyy-mm-dd>` from the default branch.
2. Apply the approved changes. In every sheet you change, set `commit_read` to the commit you
   checked, `read_date` to today and `status: draft`.
3. Run `/kb-index` if a summary, alias, dependency or flow changed.
4. Commit (`docs(<id>): update <what>`) and tell the user the branch is ready for `/kb-review`.
