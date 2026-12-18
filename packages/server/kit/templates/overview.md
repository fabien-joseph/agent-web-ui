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

# <Name>

## Purpose

What the project is for, in business terms, and who uses it.

## Tech stack

Languages, frameworks and their versions, build tool, database, messaging. Source: build files.

## Architecture

Main modules and packages, and the patterns they follow. One line per module, with its path.

## Entry points

How the project is reached: REST endpoints, message consumers, batch jobs, schedulers, CLIs. One
line each, with the class that handles it (`path/File.java#method`).

## Outputs

What it calls or produces: other services, messages, files, tables.

## Dependencies

- Calls: `<project id>` — why, through which client (`path/Client.java`).
- Called by: `<project id>` — why.

Use project ids from the index; `/kb-index` builds `system-map.md` from this section.

## Business flows

| Flow | Sheet |
| ---- | ----- |

## Configuration and environments

Profiles, important variables and what they change. Names only, never values.

## Build, test and run locally

The commands, and what they need.

## Pitfalls

Surprising behavior, known debt, traps for a newcomer. Secrets committed in the code: file and key,
never the value.

## Open questions

What could not be established from the code, and claims without a source.
