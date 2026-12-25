# Session memory

Memory notes for DeepSeek Harness agents, in three scopes.

| Scope | Id | Who sees it | Stored in |
|---|---|---|---|
| Session | `s3` | one conversation and its subagents | `~/.dsh-session-memory/sessions/<session-id>/` |
| Workspace | `w7` | every session opened in the same folder | `~/.dsh-session-memory/workspaces/<workspace-path>/` |
| Global | `g12` | every session | `~/.dsh-session-memory/global/` |

A workspace is the folder a session runs in, as DSH's workspace registry knows it (`/Users/me/proj` → `workspaces/Users-me-proj`). A session the registry does not list falls back to the working directory its header records; a conversation with no workspace simply has no workspace notes. A workspace note records the folder in its front matter, so a file moved by hand still says where it came from.

## Tools

| Tool | Does |
|---|---|
| `write_memory` | Adds a note (`scope`, `title`, `abstract`, `content`, `tags`). Refuses a duplicate title and reports notes that look alike, so the agent merges instead of piling up restatements. |
| `edit_memory` | Changes a note in place (`title`, `abstract`, `content`, `append`, `tags`) or moves it to another scope (`scope`), where it gets a new id. |
| `read_memory` | Lists notes, searches them (`query`), or reads them (`id`, several allowed; `offset` continues a long note). |
| `delete_memory` | Moves notes to the trash folder, where a person can still restore them. |

The bundled **session-memory** skill tells the agent what is worth remembering, which scope to use, and how to keep notes true.

## What the agent sees

Each session gets a short memory index in its context: every note's id, title, tags, and its **abstract** — one line each, at most 3,000 characters, in three sections (session, workspace, global) that keep at least half, a quarter, and a quarter of the budget, so a large global list can never push this session's own notes out. It is a DSH prompt *context*, recorded in the conversation only when it changes or compaction removes it — an unchanged memory costs nothing on later turns, and a change never invalidates the cached system prompt.

A note has three parts, and the split is what makes that index dense: the **title** is a label of a few words, the **abstract** is the note in one or two sentences and is printed in the index exactly as written, and the **body** holds the detail and has no length limit — `read_memory` returns it up to `readChars` characters per call and says which `offset` continues a longer one. Only the title and the abstract have limits, and they are enforced when a note is written or edited, never again: the index does no truncating, so what the writer measured is what the agent reads. A note written before abstracts existed (or a hand-written file without one) shows the first sentence of its body instead.

## The Memory side card

![The Memory side card: the note list, an opened note, and the activity log with the folders memory lives in](preview.png)

A tab in Better Sidebar's side card (or DSH's own right sidebar):

- **Notes** — one section per scope, in the scope's colour: this session's notes, this workspace's, then the global notes. A card is the note as the index reads it: the title as a headline, the abstract beneath it in quieter type, a small line with the id and the age, then the tags. Open one to read the body in full — the abstract stays above it as the deck — edit it, move it with the segment under the card, or delete it. **+** adds a note by hand in the scope the editor shows, with the same three fields the agent's `write_memory` takes.
- **Folders** — pinned under the Notes list: the four folders memory lives in — this session, this workspace, global, and the trash — each with its path, a copy button, and a button that shows the folder. The heading folds the rows away, and the choice is remembered.
- **Activity** — everything that happened to memory in this conversation, newest first and grouped by day: who saved, edited, moved, deleted, or read which note, and when. Who is the name the writing session goes by — a conversation's title, or a subagent's name — rather than "Agent"; the card's own edits are **you**, and a file changed outside the plugin is **unknown**. A row of tinted tiles counts each kind, and a click hides or shows it (remembered; reads start hidden). The strip at the bottom counts the rows and says how many the tiles hide.

The header carries the **Notes** / **Activity** tabs, the number of session, workspace, and global notes, **New note**, and Refresh. The card shares its look with the Sessions card of [dsh-session-handoff](https://github.com/RolandXMR/dsh-session-handoff): the same header, tiles, timeline, chips, and bottom strip, from one block of styles and parts that both plugins carry (marked `side-card kit` in `client.js`).

## Files

One Markdown file per note, with its fields in a front-matter block:

```markdown
---
id: "w4"
title: "Builds with pnpm -w build"
abstract: "The web shell is built with pnpm; npm install rewrites the lockfile and breaks the dev server."
tags: ["build"]
created: "2026-12-10T06:20:00.000Z"
updated: "2026-12-10T06:20:00.000Z"
createdBy: "agent"
createdByName: "Refine Plugin"
updatedBy: "agent"
updatedByName: "Refine Plugin"
session: "session-…"
workspace: "/Users/me/proj"
sum: "6a1f0c3d9b7e2450"
---

The repo builds with `pnpm -w build`; npm install breaks the lockfile.
```

`createdBy` and `updatedBy` are the kind of writer — `agent`, `user`, or `unknown` — and the `…ByName` fields name the agent that wrote, as its session was called at that moment. `sum` is a digest of the title, abstract, tags, and body: the plugin writes it on every save, so text that no longer hashes to it was edited outside the card, and the note reads as `unknown` — the change stands, the author does not.

Edit or add files with any editor; the card and the agent's index pick the change up. Writes are atomic, and ids are never reused.

## Configuration

`home`, `maxTitleChars` (120; longer titles are refused), `maxAbstractChars` (200; longer abstracts are refused), `readChars` (4000; how much of a body one `read_memory` call returns, 0 for all), `maxSessionNotes` (20; the bundled patch sets 50), `maxWorkspaceNotes` (30), `maxGlobalNotes` (40; the bundled patch sets 100), `promptChars` (3000; 0 turns the index off), `previewChars` (120; how much of the body stands in for a missing abstract), `logReads` (true). The `DSH_SESSION_MEMORY_HOME` environment variable overrides `home`.
