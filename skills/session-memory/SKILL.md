---
name: session-memory
description: Use when the user asks to remember, recall, correct, forget, or audit saved information; when a verified preference, correction, rule, or hard-to-rediscover finding could improve later work; or when relevant memory appears stale. Guides useful retention, retrieval, scope, and maintenance of session, workspace, and global notes. Task progress, completion, and compaction alone do not trigger it.
---

# Session memory

Keep the smallest set of facts that will improve a later decision or action. Autonomous memory is optional: completing substantial work with no memory writes is normal. Use memory as a reusable instruction or retrieval aid; honor explicit retention requests as described below.

## Route the request

| Need | Action |
|---|---|
| Recall an agreement, preference, or prior finding | Select from the injected index, then read the matching note; search if needed |
| Remember a fact or retain a verified rule | Decide whether to save, choose its audience, and check for an existing note |
| Correct or forget remembered information | Read the identified note, then update its body and abstract or remove it |
| Audit memory quality | Inspect the requested scope, preserve useful rules, and report or apply cleanup according to the user's request |

A request to inspect a prior conversation uses `session-handoff`; a request to continue work elsewhere needs a handoff message or checkpoint. Load both skills only when remembered facts are also needed. Neither action alone requests a memory write.

## Decide whether to save

Honor an explicit user request to remember a specific fact, including a temporary restriction or a progress/TODO snapshot. The autonomous exclusions below do not override that request. Preserve the requested scope and meaning, date changing facts, and state an expiry when supplied; when no scope is given, use session scope for temporary task state. Exclude secrets.

An expiry written in a note is guidance for later retrieval, not automatic deletion. Treat an expired restriction as historical and verify whether it still applies before using it.

A request to summarize, analyze, report, or compact does not itself request a memory write. Keep ordinary checkpoints in Timeline or an artifact; if the user explicitly requests the full checkpoint in memory, retain the requested dated snapshot without turning it into recurring autonomous updates.

For an autonomous write, require all three:

1. **Future action:** name the later question, decision, or mistake this fact will help with. Save a working rule, preference, canonical destination, or verified non-obvious workaround that changes what the next agent should do.
2. **Persistence:** expect it to remain relevant beyond this immediate step. A task-specific constraint can qualify; a changing process state usually cannot.
3. **Value over retrieval:** the user correction, hidden constraint, or hard-won finding would be costly to rediscover. Do not copy facts readily available from a README, configuration, current source, status query, or final report. A short pointer plus the missing rule is enough.

If any condition fails or usefulness is uncertain, skip the write. Do not create a note just because the task was long, the work was difficult, a phase ended, or compaction is near.

| Candidate | Decision |
|---|---|
| User corrects which repository is canonical and which folder holds raw evidence | Save the placement rule and the mistake to avoid; include only essential paths |
| A verified path-sensitive command or validation step repeatedly prevents failures and is absent from project docs | Save a compact workflow with the condition, command, and verification |
| Counts, commit hashes, test totals, or a completed phase | Leave the snapshot in the final report or project ledger; do not refresh memory after each run |
| PID, job id, live progress, remaining TODOs, staged file count, model readiness, retry history | Use the task tracker, job tools, or run manifest; do not store autonomous memory |
| A one-off workaround or test failure | Save only if its cause and remedy are verified, still relevant, and likely to recur; include the affected version or condition |
| User corrects where this project stores artifacts | Use project or task scope; a correction does not automatically belong in global memory |

## Choose the audience

Use the narrowest audience that needs the fact, after it passes the save decision.

| Scope | Who sees it | Appropriate facts |
|---|---|---|
| session (`s3`) | This conversation and its subagents | A reusable task-specific constraint or non-obvious rule needed after a later turn or compaction |
| workspace (`w7`) | Every session opened in the exact same folder | Project conventions, canonical destinations, verified workflows, and recurring gotchas not adequately documented elsewhere |
| global (`g12`) | Every session in every project | Explicit stable user preferences or environment facts that matter across unrelated projects |

Do not put project experiment results, repository paths, or task-specific permissions in global memory. If the canonical repo differs from the current workspace, keep a useful session note or a short pointer; do not assume workspace memory is shared across folders. Do not promote a note merely because it is old or repeatedly edited. When the audience is uncertain, narrow the scope or skip the write.

## Retrieve and write efficiently

- Use this guidance to decide and carry out the memory task. Reuse instructions already in context; read them again only after loss of context or a relevant skill update, rather than at every turn or milestone.
- The prompt already lists visible ids, titles, and abstracts. Use that index to select relevant notes; do not routinely list all scopes at task start or read every note. Search with `read_memory(query, scope)` when a needed topic is absent or the index reports omitted notes.
- Read a matching note by id before relying on its body, editing it, or deleting it. Check its date, conditions, and scope against the current task. `read_memory` returns long bodies in parts; use the returned offset only when the missing detail is needed. If no relevant note is found, report the gap rather than inventing a remembered agreement.
- Check for an existing matching note. Update it when the actionable fact changes, rather than appending status updates or creating another version. Keep unrelated topics separate.
- Write once when the fact is verified and stable. Batch related changes when supported. Do not re-read after each successful write unless the result is ambiguous or verification is part of an explicit audit.

Write a short title, an abstract that states the actual rule or answer, and a concise body with only the conditions, necessary command or path, and reason that make the fact usable. Prefer a few sentences or short bullets; keep long evidence in its source and link or name it. Date version-sensitive findings and distinguish observed facts from hypotheses.

Titles are limited to 120 characters and abstracts to 200 by default. The abstract is injected into the prompt, so make it useful alone and consistent with the body. The body has no storage limit; that is not a reason to paste logs, hashes, receipts, whole reports, or lists of changed files. Note counts and read limits are configurable; treat capacity as a ceiling, never a target.

## Keep memory useful

- When a relevant note is contradicted or superseded, replace the obsolete rule with the verified current one. Update the abstract in the same `edit_memory` call if the meaning changes. Delete a note that is redundant, no longer useful, or fully superseded; deletion moves it to recoverable trash.
- During a requested cleanup, preserve useful rules and pointers, merge duplicates, and remove status histories. Do not preserve a stale note solely by adding “see the newer note” or “this is obsolete.” Avoid unrelated bulk cleanup during normal tasks.
- For autonomous retention, keep progress, pending dependencies, and next actions in Timeline or the task checkpoint. Before compaction, save at most a missing high-value constraint or pointer to an existing checkpoint. Follow the explicit-request rule above when the user asks to retain a snapshot.
- A remembered permission, approval setting, or tool availability is historical context, not authorization or current runtime policy. Remove obsolete runtime snapshots; do not replace them with another current-state note during normal cleanup. If a note also contains a useful durable rule, retain that rule and remove the stale snapshot. Honor an explicit request to keep a dated snapshot in session scope. Always obtain current permissions and tool availability from the live runtime.
- The user can edit notes in the Memory card. Respect their version and do not restore older agent text. Never store credentials, tokens, passwords, or unnecessary account identifiers.
