/**
 * The memory index the model sees: one line per note — id, title, tags, and
 * the start of the body — under a fixed character budget.
 *
 * It is registered as a DSH prompt *context*, not a system-prompt section.
 * The agent loop records a context's text in the conversation only when it
 * changed (or compaction removed it), so an unchanged index costs nothing on
 * later turns and a change never invalidates the cached system prompt.
 * Bodies longer than the preview stay on disk until read_memory asks for
 * them: the index/body split of Claude Code's MEMORY.md, with a hard cap.
 *
 * Three sections, narrowest first: this conversation, this workspace, and
 * everything. This conversation keeps at least half the budget and each of the
 * other two at least a quarter, so a large global list can never push this
 * session's own notes out of the prompt.
 *
 * @module dsh-session-memory/context
 */

import { SCOPES } from './note.js'

const HEAD = 'Memory notes saved with dsh-session-memory. s-ids belong to this session, w-ids to every session in this workspace, g-ids to every session. Each line is a title and the start of the note; read_memory with the id gives the full text, a long note in parts.'

/** The least share of the body budget each scope keeps. */
const SHARE = { session: 0.5, workspace: 0.25, global: 0.25 }

/** One note as an index line. */
export function indexLine(note, previewChars) {
  const tags = note.tags?.length > 0 ? ` [${note.tags.join(', ')}]` : ''
  const flat = String(note.content ?? '').replace(/\s+/gu, ' ').trim()
  const preview = flat.length <= previewChars ? flat : `${flat.slice(0, previewChars).replace(/\s+\S*$/u, '')}…`
  return `- ${note.id} ${note.title}${tags}${preview === '' ? '' : ` — ${preview}`}`
}

function fill(lines, budget) {
  const kept = []
  let used = 0
  for (const line of lines) {
    if (used + line.length + 1 > budget) break
    kept.push(line)
    used += line.length + 1
  }
  return { kept, used }
}

function section(name, notes, kept) {
  const hidden = notes.length - kept.length
  return [
    '', `${name[0].toUpperCase()}${name.slice(1)} notes (${notes.length}):`, ...kept,
    ...(hidden > 0 ? [`(${hidden} older ${name} note${hidden === 1 ? '' : 's'} not listed; read_memory scope "${name}" lists all)`] : []),
  ]
}

/** Characters of a list of lines joined with newlines, plus the newline before it. */
const size = lines => lines.reduce((sum, line) => sum + line.length + 1, 0)

/**
 * The index text for one conversation, or '' when there is nothing to show (an
 * empty context contributes nothing to the prompt). The whole text fits in
 * `promptChars`; only the heading, the section titles, and the counts are
 * shown regardless.
 * @param {{session?: object[], workspace?: object[], global?: object[]}} notes - each list newest first.
 * @param {{promptChars: number, previewChars: number}} options
 */
export function renderIndex(notes, { promptChars, previewChars }) {
  const groups = SCOPES.map(name => [name, notes?.[name] ?? []]).filter(([, list]) => list.length > 0)
  if (promptChars <= 0 || groups.length === 0) return ''
  // The frame — heading, section titles, and a "not listed" line for each
  // section in case it overflows — comes off the budget first.
  const frame = HEAD.length + groups.reduce((sum, [name, list]) => sum + size(section(name, list, [])), 0)
  const budget = Math.max(0, promptChars - frame)
  const lists = groups.map(([name, list]) => [name, list.map(note => indexLine(note, previewChars))])
  const kept = {}
  let used = 0
  for (let at = 0; at < lists.length; at += 1) {
    const [name, lines] = lists[at]
    // Whatever the sections after this one do not need is theirs to take, but
    // never less than its own share.
    const rest = lists.slice(at + 1).reduce((sum, [, later]) => sum + size(later), 0)
    const share = SHARE[name] ?? 0
    const room = Math.max(budget - used - Math.min(rest, Math.floor(budget * (1 - share))), Math.floor(budget * share))
    const got = fill(lines, Math.max(0, Math.min(room, budget - used)))
    kept[name] = got.kept
    used += got.used
  }
  return [HEAD, ...groups.flatMap(([name, list]) => section(name, list, kept[name]))].join('\n')
}
