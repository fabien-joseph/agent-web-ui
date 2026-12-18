---
name: kb-index
description: Rebuild the project index in AGENTS.md and the system map from the project sheets. Use after adding or changing a project sheet, or to resolve a merge conflict in AGENTS.md or system-map.md.
---

Rebuild the generated parts of the knowledge base. They are derived from the sheets; never edit them
by hand, and resolve a merge conflict in them by running this again.

## Project index

1. Read only the front matter of every `projects/*/overview.md` (`project`, `aliases`, `summary`).
2. Replace what lies between `<!-- kb-index:start` and `<!-- kb-index:end -->` in `AGENTS.md`
   with a table sorted by project id, one line per project:

   ```markdown
   | Project | Aliases     | Summary                                    | Sheet                       |
   | ------- | ----------- | ------------------------------------------ | --------------------------- |
   | orders  | Orders, ORD | Order intake and tracking for the web shop | projects/orders/overview.md |
   ```

3. Leave everything else in `AGENTS.md` as it is.

## System map

1. Read the "Dependencies" section of every `projects/*/overview.md`.
2. Replace what lies between `<!-- kb-system-map:start -->` and `<!-- kb-system-map:end -->` in
   `system-map.md` with:
   - a Mermaid `flowchart LR` with one node per project and one arrow per "Calls" line, labelled
     with its purpose in a few words;
   - below it, a table `| From | To | Why | Source sheet |`.

   A project of `<root>` without a sheet yet is a plain node, like the others. Only a system
   outside the base (a carrier, a SaaS, a service with no folder in `<root>`) is shown with
   `[(name)]`.

3. When two sheets disagree (A says it calls B, B does not list A among its callers), keep the arrow
   and list the disagreement under the table for the next `/kb-update`.

Report what changed in one or two lines. Do not commit on your own unless a workflow that called
you does.
