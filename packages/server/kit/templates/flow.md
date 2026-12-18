---
project: <id>
flow: <flow-id> # lowercase, also the file name: projects/<id>/flows/<flow-id>.md
summary: <One sentence: what the flow does.>
branch_read: main
commit_read: <short sha>
read_date: <yyyy-mm-dd>
author: agent (<model's real name, or unknown>)
reviewed_by:
status: draft # draft | reviewed
---

# <Flow name> — <Project name>

## Trigger

What starts the flow (a request, a message, a schedule), with its entry point
(`path/File.java#method`).

## Steps

1. <What happens> — `path/File.java#method`
2. …

## States and transitions

The states the flow goes through and what moves it from one to the next. Add a Mermaid diagram when
the flow branches:

```mermaid
stateDiagram-v2
  [*] --> Received
  Received --> Done
```

## Errors and retries

What can fail, how it is detected, what is retried and how often, what ends up where.

## Projects involved

Other projects the flow goes through, with links to their sheets (`../../<id>/overview.md`).

## References

Reference documents the flow follows, with the section (`../../../references/<doc>/<doc>.md §4.2`).

## Open questions
