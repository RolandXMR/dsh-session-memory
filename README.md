# dsh-session-memory

Memory notes for DeepSeek Harness agents, in two scopes.

## Install

```sh
dsh plugin add github:RolandXMR/dsh-session-memory
```

or, from a checkout, link it into a profile: `"dsh-session-memory": "link:/path/to/dsh-session-memory"` and add it to `dsh.profile.bundles`. Better Sidebar is optional; without it the Memory tab lives in DSH's own right sidebar.

Requires DSH `>=0.2.2-rc.5 <0.3.0` and Node 22+. No runtime dependencies.

| Scope | Id | Who sees it | Stored in |
|---|---|---|---|
| Session | `s3` | one conversation and its subagents | `~/.dsh-session-memory/sessions/<session-id>/` |
| Global | `g12` | every session | `~/.dsh-session-memory/global/` |

## Tools

| Tool | Does |
|---|---|
| `write_memory` | Adds a note (`scope`, `title`, `content`, `tags`). Refuses a duplicate title and reports notes that look alike, so the agent merges instead of piling up restatements. |
| `edit_memory` | Changes a note in place (`title`, `content`, `append`, `tags`) or moves it between scopes (`scope`). |
| `read_memory` | Lists notes, searches them (`query`), or reads them (`id`, several allowed; `offset` continues a long note). |
| `delete_memory` | Moves notes to the trash folder, where a person can still restore them. |

The bundled **session-memory** skill tells the agent what is worth remembering, which scope to use, and how to keep notes true.

## What the agent sees

Each session gets a short memory index in its context: every note's id, title, tags, and the start of its body, at most 3,000 characters. It is a DSH prompt *context*, recorded in the conversation only when it changes or compaction removes it — an unchanged memory costs nothing on later turns, and a change never invalidates the cached system prompt. Bodies are saved whole, with no length limit; `read_memory` returns one at a time up to `readChars` characters and says which `offset` continues a longer one.

## The Memory side card

![The Memory side card: the note list, an opened note, and the activity log with the folders memory lives in](docs/preview.png)

A tab in Better Sidebar's side card (or DSH's own right sidebar):

- **Notes** — this session's notes and the global notes as cards. Open one to read it in full, edit it, move it to the other scope, or delete it. **+** adds a note by hand.
- **Folders** — pinned under the Notes list: the three folders memory lives in — this session, global, and deleted (the trash) — each with its path, a copy button, and a button that shows the folder. The heading folds the rows away, and the choice is remembered.
- **Activity** — everything that happened to memory in this conversation, newest first and grouped by day: who (agent or you) saved, edited, moved, deleted, or read which note, and when. A row of tinted tiles counts each kind, and a click hides or shows it (remembered; reads start hidden). The strip at the bottom counts the rows and says how many the tiles hide.

The header carries the **Notes** / **Activity** tabs, the number of session and global notes, **New note**, and Refresh. The card shares its look with the Sessions card of [dsh-session-handoff](https://github.com/RolandXMR/dsh-session-handoff): the same header, tiles, timeline, chips, and bottom strip, from one block of styles and parts that both plugins carry (marked `side-card kit` in `client.js`).

## Files

One Markdown file per note, with its fields in a front-matter block:

```markdown
---
id: "g4"
title: "Answer in Chinese"
tags: ["preference"]
created: "2026-12-10T06:20:00.000Z"
updated: "2026-12-10T06:20:00.000Z"
createdBy: "agent"
updatedBy: "agent"
---

The user wants replies in Chinese, with code and identifiers left in English.
```

Edit or add files with any editor; the card and the agent's index pick the change up. Writes are atomic, and ids are never reused.

## Configuration

`home`, `maxTitleChars` (120; longer titles are refused), `readChars` (4000; how much of a body one `read_memory` call returns, 0 for all), `maxSessionNotes` (50), `maxGlobalNotes` (100), `promptChars` (3000; 0 turns the index off), `previewChars` (120), `logReads` (true). The `DSH_SESSION_MEMORY_HOME` environment variable overrides `home`.

## Design notes

- **Two scopes, one id space each.** The id prefix says where a note lives, so only `write_memory` and a move name a scope.
- **Consolidate, don't pile up.** Duplicate titles are refused and look-alike notes are reported at write time — the update-or-add decision Mem0 makes, made by the agent that is already in the loop, with no extra model call.
- **Index in context, bodies on demand.** The index/body split of Claude Code's `MEMORY.md`, with a hard character budget.
- **Subagents share their conversation's memory.** A subagent (and a `subagent_fork` child) reads and writes the session memory of the conversation that started it. An ordinary fork starts with its own empty session memory.
- **Deleted, not destroyed.** `delete_memory` moves files to `~/.dsh-session-memory/.trash/`.

## Develop

```sh
npm run check   # syntax check + smoke test against a temporary home
```

## License

MIT
