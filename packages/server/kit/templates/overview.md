---
project: <id> # stable lowercase id, also the folder name and the key in locations.yaml
aliases: [<Name>, <Other name>] # what people call it; used to find it in the index
summary: <One sentence: what the project does, for whom.>
repo: <clone URL> # `git remote get-url origin`; empty when there is none
reference_branch: main # the branch the sheets describe
branch_read: main # the branch read for this sheet
commit_read: <short sha> # last commit read
read_date: <yyyy-mm-dd>
author: agent (<model's real name, or unknown>)
reviewed_by: # filled in when a person merges the review
status: draft # draft | reviewed
---

<!-- A map of the code for agents: where things are and why, never a copy of what the code says.
     Terse lines, no prose. Each line names an anchor: a path, a key type, a search term. -->

# <Name>

## Purpose

2–4 lines: the business it serves, its users, its place among the other projects.

## Stack

One line: languages, main frameworks (major versions), build tool, storage, messaging.

## Zones

| Zone | Path | Owns | Anchors |
| ---- | ---- | ---- | ------- |

One row per module or package that holds logic, as deep as useful (`orders/`, not every class).
"Owns": the responsibility, in business words. "Anchors": the key types and search terms that lead
to the logic (`OrderStatus`, `OrderStateMachine`, grep `transitionTo(`).

## Where to look

| Question | Go to | Search |
| -------- | ----- | ------ |

The questions a developer will ask ("when does an order change state?", "where are prices
computed?", "what is sent to shipping?"), each with the zone or file and what to search there. The
answer itself stays in the code.

## Entry points

By kind, with where they live and their naming pattern: REST (`*Controller` in `web/`), consumers,
jobs, CLIs. Name only the few that matter; the rest is found by the pattern.

## Dependencies

- Calls: `<project id>` — why, through which client (`path/Client.java`).
- Called by: `<project id>` — why.

Use project ids from the index; `/kb-index` builds `system-map.md` from this section.

## Business flows

| Flow | Trigger | Route | Sheet |
| ---- | ------- | ----- | ----- |

"Route": the zones and projects it goes through (`web → orders → events → shipping`). "Sheet":
a link, or `-` when this row says all there is.

## Rules

Business rules that matter and rarely change ("a shipped order cannot be cancelled"), each with the
place that enforces it. Not the full list of cases: that is in the code.

## Configuration

Where configuration lives (files, profiles, prefixes) and the few switches that change behavior.
Names only, never values.

## Build and run

The commands, and what they need.

## Pitfalls

Traps the code does not show at first sight: surprising behavior, debt, a zone being replaced, a
misleading name. Secrets committed in the code: file and key, never the value.

## Open questions

What could not be established from the code.
