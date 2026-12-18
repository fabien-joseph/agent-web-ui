---
name: kb-review
description: Review a knowledge-base branch written by another agent, checking every claim against the code, and write a review report. Use when the user asks to review or check a kb/ branch or merge request of the knowledge base.
---

Review the knowledge-base branch: $ARGUMENTS

You did not write this branch and must not trust it. Check it against the code. This session should
run on another model than the one in the sheets' `author`: if it is the same, or either is "auto"
or unknown, tell the user before you start. If this conversation wrote or changed the branch, do not
review it: ask the user to open a new conversation for the review.

## 1. Read the change

1. Check that the base has no uncommitted changes (`git status --short`); stop if it has.
2. Find the default branch and list the change: `git diff --stat <default>...<branch>`, then read
   `git diff <default>...<branch>` file by file.
3. For each project concerned, resolve its folder (AGENTS.md, Project locations) and check that the
   `commit_read` of the changed sheets exists there.

## 2. Check every claim

For each technical statement in the added or changed lines, open the cited source at `commit_read`
(`git -C <path> show <commit_read>:<file>`) and classify it:

- **Wrong**: the code says otherwise.
- **No source**: no citation, or the cited file, class or method does not exist.
- **Unsupported**: the source exists but does not show what is claimed; an inference not marked as
  one; a claim resting only on a comment, a README or a name. Comments state intent: check what the
  code does. Test every claim of safety (idempotent, thread-safe, safe across instances, rollback)
  against the scenario it rules out, such as two instances or a retry, and look for its mechanism.
- **Missing**: something important in the code that the sheet leaves out (an entry point, an error
  path, a dependency, a secret committed in the project's code), or a project of `<root>` described
  as an external or unknown system.
- **Sensitive**: a secret, a configuration value, customer data, a sensitive internal URL.

Also check the form: front matter complete, template sections present, English, relative links that
resolve, files under ~400 lines, index and system map in line with the sheets.

## 3. Report

1. Write `reviews/<branch with / replaced by ->.md`:

   ```markdown
   ---
   branch: <branch>
   reviewed_commit: <short sha of the branch>
   reviewer: agent (<your model's real name, or unknown>)
   date: <yyyy-mm-dd>
   verdict: to fix | acceptable
   ---

   # Review of <branch>

   ## Findings

   | #   | File:line | Kind | Finding | Evidence |
   | --- | --------- | ---- | ------- | -------- |

   ## Checked and correct

   Number of claims checked, and anything notable.
   ```

   `to fix` as soon as there is a Wrong or Sensitive finding.

2. Change nothing else. Commit the report on the reviewed branch
   (`git switch <branch>`, commit `docs: review <branch>`, then switch back) and tell the user the
   verdict and the main findings. The writer fixes; a person merges and sets `status: reviewed` and
   `reviewed_by` in the sheets.
