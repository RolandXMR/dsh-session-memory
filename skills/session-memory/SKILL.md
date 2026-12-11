---
name: session-memory
description: Keep memory notes with the write_memory, edit_memory, read_memory, and delete_memory tools — session notes for this conversation, workspace notes for every session opened in the same folder, global notes for every session. Use when the user asks you to remember, note, forget, or recall something, when you learn a durable fact, decision, preference, or correction worth keeping, before long work that compaction may cut, or when a memory note in your context is wrong or outdated.
---

# Session memory

Memory is a set of notes. Each note has an id, a short title, an abstract, a body, and optional tags. A list of the notes you can see — id, title, and the whole abstract — is already in your context under "Memory notes"; you do not need to call `read_memory` to know what exists.

The three parts have three jobs, and only two of them are limited:

| Part | Limit | What it is for |
|---|---|---|
| title | 120 characters | a label, a few words: it is what the side card shows first |
| abstract | 200 characters | the note in one or two sentences — this exact text is what your prompt shows, so it must carry the point on its own |
| body | none | the whole note, read a part at a time with `read_memory`; keep as much detail as the fact deserves |

| Scope | Id | Who sees it | Put here |
|---|---|---|---|
| session | `s3` | this conversation only, including its subagents | the task's goal and constraints, decisions made so far, paths and commands that work, dead ends to avoid, what is left to do |
| workspace | `w7` | every session opened in this folder | how this project is built, tested, and laid out; its conventions; the gotchas of its code — anything the next session in this folder would ask again |
| global | `g12` | every session, now and later | the user's stable preferences, corrections they gave you, facts about their environment that hold everywhere |

When unsure, use **session**. Move a note up (`edit_memory` with `scope: "workspace"` or `"global"`) once it proves durable: a fact about this project belongs in its workspace, a fact about the person in global. Never store secrets, tokens, or passwords in any scope.

## When to write

- The user says "remember", "note this", "from now on", or corrects you. A correction or a preference that applies beyond this task goes to **global**.
- You reach a decision, discover a non-obvious fact (a build command, a gotcha, where something lives), or rule out an approach — and losing it would cost time later. Write it to **session**: compaction can drop the conversation, but notes stay.
- The fact is about this project rather than this task — the test command, the file that owns the routing, a convention the repo follows — and the next session in this folder should not have to rediscover it. Write it to **workspace**.
- Before a long stretch of work, save the goal and the constraints the user gave you.

Do not write what the code, the repository, or the conversation's next turn already makes obvious, and do not log progress step by step.

## How to write a good note

- One fact, decision, or preference per note. The title names it in a few words ("Tests run with `pnpm -w test`"), the abstract says what it answers, and the body gives the detail and the reason, readable by a session that never saw this conversation.
- Write the abstract for someone who will read only that line and then decide whether to open the note: the conclusion, the rule, the number, the "do X, never Y". Do not restate the title in other words, do not describe the note ("this note explains…"), and leave the code, the logs, and the paths in the body.
- Prefer absolute dates and paths over "today" or "this folder".
- Before writing, look at the list in your context. If a note already covers the topic, **edit it** instead of adding a second one. `write_memory` refuses a duplicate title and reports notes that look alike: if the new note repeats one of them, merge them (`edit_memory` on one, `delete_memory` on the other).
- A scope holds a set number of notes — 20 for session, 30 for workspace, 40 for global — and `write_memory` refuses the next one when it is full. That is a signal to merge notes that say the same thing and delete the ones that stopped being true, not a reason to squeeze a second fact into an existing note.

## Keep it true

- When a note turns out wrong or stale, fix it with `edit_memory` right away, or delete it. A wrong note misleads every later turn.
- `edit_memory` with `append` adds a paragraph; with `content` it replaces the body. Changing either one leaves the abstract as it was, and the tool reminds you: if the note now says something else, pass `abstract` in the same call to rewrite it. An abstract that contradicts its body is worse than none.
- The list in your context shows the abstract, not the body. Call `read_memory` with the id before you rely on details, and `read_memory` with `query` to search when the list says notes were left out. A long body comes back in parts; the reply names the `offset` that continues it.
- A note written before abstracts existed has none, and shows its first sentence instead. If you edit one, give it an abstract.

## The person can see and change memory

The user sees every note in the Memory side card and can add, edit, move, or delete notes there. A note they changed shows "by user". Treat their version as the truth, and do not write back an older version you remember.
