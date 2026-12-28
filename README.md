# dsh-session-memory

Memory notes for DeepSeek Harness agents, in three scopes: this conversation, this workspace, and everything.

## Install

```sh
dsh plugin add github:RolandXMR/dsh-session-memory
```

or, from a checkout, link it into a profile: `"dsh-session-memory": "link:/path/to/dsh-session-memory"` and add it to `dsh.profile.bundles`. Better Sidebar is optional; without it the Memory tab lives in DSH's own right sidebar.

Requires DSH `>=0.3.0-rc.5 <0.5.0` and Node 22+. No runtime dependencies.

| Scope | Id | Who sees it | Stored in |
|---|---|---|---|
| Session | `s3` | one conversation and its subagents | `~/.dsh-session-memory/sessions/<session-id>/` |
| Workspace | `w7` | every session opened in the same folder | `~/.dsh-session-memory/workspaces/<workspace-path>/` |
| Global | `g12` | every session | `~/.dsh-session-memory/global/` |

A workspace is the folder a session runs in, as DSH's workspace registry knows it (`/Users/me/proj` → `workspaces/Users-me-proj`): on DSH 0.4, the main directory of the workspace's default environment; before, its recorded path. Use it for what is true of that project — its build command, its layout, its conventions — and not for one task's details (session) or the person's own preferences (global).

## Tools

| Tool | Does |
|---|---|
| `write_memory` | Adds a note (`scope`, `title`, `abstract`, `content`, `tags`). Refuses a duplicate title and reports notes that look alike, so the agent merges instead of piling up restatements. |
| `edit_memory` | Changes a note in place (`title`, `abstract`, `content`, `append`, `tags`) or moves it between scopes (`scope`). |
| `read_memory` | Lists notes, searches them (`query`), or reads them (`id`, several allowed; `offset` continues a long note). |
| `delete_memory` | Moves notes to the trash folder, where a person can still restore them. |

The bundled **session-memory** skill tells the agent what is worth remembering, which scope to use, and how to keep notes true.

## What the agent sees

Each session gets a short memory index in its context: every note's id, title, tags, and its **abstract** — one line each, at most 3,000 characters, in three sections (session, workspace, global) that keep at least half, a quarter, and a quarter of the budget, so a large global list can never push this session's own notes out. It is a DSH prompt *context*, recorded in the conversation only when it changes or compaction removes it — an unchanged memory costs nothing on later turns, and a change never invalidates the cached system prompt.

A note has three parts, and the split is what makes that index dense: the **title** is a label of a few words, the **abstract** is the note in one or two sentences and is printed in the index exactly as written, and the **body** holds the detail and has no length limit — `read_memory` returns it up to `readChars` characters per call and says which `offset` continues a longer one. Only the title and the abstract have limits, and they are enforced when a note is written or edited, never again: the index does no truncating, so what the writer measured is what the agent reads. A note written before abstracts existed (or a hand-written file without one) shows the first sentence of its body instead.

## The Memory side card

![The Memory side card: the note list, an opened note, and the activity log with the folders memory lives in](docs/preview.png)

A tab in Better Sidebar's side card (or DSH's own right sidebar):

- **Notes** — one section per scope: this session's notes, this workspace's notes, and the global notes, as cards with the scope's colour. A card is the note as the index reads it: the title as a headline, the abstract beneath it in quieter type, a small line with the id and the age, then the tags. Open one to read the body in full — the abstract stays above it as the deck — edit it, move it to another scope with the segment under the card, or delete it. **+** adds a note by hand, in whichever scope you pick — the editor asks for a title, an abstract, and a body.
- **Folders** — pinned under the Notes list: the four folders memory lives in — this session, this workspace, global, and the trash — each with its path, a copy button, and a button that shows the folder. The heading folds the rows away, and the choice is remembered.
- **Activity** — everything that happened to memory in this conversation, newest first and grouped by day: who saved, edited, moved, deleted, or read which note, and when. Who is the session that made the change, under the name it goes by — the conversation's title, or a subagent's name — so a row says `Refine Plugin saved s4` and not `Agent saved s4`. A change made in the card is **you**; one the plugin never saw, a file edited by hand, is **unknown**. A row of tinted tiles counts each kind, and a click hides or shows it (remembered; reads start hidden). The strip at the bottom counts the rows and says how many the tiles hide.

The header carries the **Notes** / **Activity** tabs, the number of session, workspace, and global notes, **New note**, and Refresh. The card shares its look with the Sessions card of [dsh-session-handoff](https://github.com/RolandXMR/dsh-session-handoff): the same header, tiles, timeline, chips, and bottom strip, from one block of styles and parts that both plugins carry (marked `side-card kit` in `client.js`).

## Files

One Markdown file per note, with its fields in a front-matter block:

```markdown
---
id: "g4"
title: "Answer in Chinese"
abstract: "The user wants replies in Chinese; code and identifiers stay in English."
tags: ["preference"]
created: "2026-12-10T06:20:00.000Z"
updated: "2026-12-10T06:20:00.000Z"
createdBy: "agent"
createdByName: "Refine Plugin"
updatedBy: "agent"
updatedByName: "Refine Plugin"
sum: "6a1f0c3d9b7e2450"
---

The user wants replies in Chinese, with code and identifiers left in English.
```

`createdBy` and `updatedBy` say what kind of writer a note had — `agent`, `user` (the card), or `unknown` — and the `…ByName` fields say which agent, by the name its session went by when it wrote: a conversation's title, or a subagent's name. A note with no author fields was not written here, so it reads as `unknown` rather than claiming to be the person.

`sum` is a short digest of the note's title, abstract, tags, and body. The plugin rewrites it on every save, so a file whose text no longer hashes to it was edited outside the card: the text stands, but who changed it is not knowable, so the note reads as `unknown` and takes the file's own timestamp. Saving it again from the card or a tool writes a fresh digest and a new author.

Edit or add files with any editor; the card and the agent's index pick the change up. Writes are atomic, and ids are never reused.

## Configuration

`home`, `maxTitleChars` (120; longer titles are refused), `maxAbstractChars` (200; longer abstracts are refused), `readChars` (4000; how much of a body one `read_memory` call returns, 0 for all), `maxSessionNotes` (20; the bundled patch sets 50), `maxWorkspaceNotes` (30), `maxGlobalNotes` (40; the bundled patch sets 100), `promptChars` (3000; 0 turns the index off), `previewChars` (120; how much of the body stands in for a missing abstract), `logReads` (true). The `DSH_SESSION_MEMORY_HOME` environment variable overrides `home`.

## Design notes

- **Three scopes, one id space each.** The id prefix (`s`, `w`, `g`) says where a note lives, so only `write_memory` and a move name a scope.
- **A scope is an origin, not a name.** Every call carries `{ session, workspace }` — the conversation whose memory is shared (a subagent's is its parent's) and the folder it runs in — so no caller can reach another conversation's or another workspace's notes by passing the wrong id.
- **Consolidate, don't pile up.** Duplicate titles are refused and look-alike notes are reported at write time — the update-or-add decision Mem0 makes, made by the agent that is already in the loop, with no extra model call.
- **Index in context, bodies on demand.** The index/body split of Claude Code's `MEMORY.md`, with a hard character budget.
- **Subagents share their conversation's memory.** A subagent (and a `subagent_fork` child) reads and writes the session memory of the conversation that started it. An ordinary fork starts with its own empty session memory, and every session in a workspace shares that workspace's notes.
- **The workspace is a folder, not a project file.** DSH's registry maps a session to the folder it was opened in; the notes are named after that path, so a person finds `workspaces/Users-me-proj/` without a lookup table.
- **Deleted, not destroyed.** `delete_memory` moves files to `~/.dsh-session-memory/.trash/`.
- **Every change names its author.** A tool call is recorded with the writing session and the name it goes by — read from DSH's session titles, or from the subagent tree for a child — in the activity log and in the note's front matter. The card's own edits are the person; a file changed outside the plugin is `unknown`, found by comparing the note's own digest with its text. A name is taken at write time, like a git author, so renaming a conversation later does not rewrite history.

## Develop

```sh
npm run check   # syntax check + smoke test against a temporary home
```

## License

MIT
