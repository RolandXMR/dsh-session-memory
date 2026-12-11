/**
 * The memory index the model sees: one line per note — id, title, tags, and
 * the abstract — under a fixed character budget.
 *
 * The abstract is printed exactly as it was written. Its length was already
 * checked when the note was saved (`maxAbstractChars`), so nothing here cuts
 * it: the one place that decides how long a line may be is the writer.
 * A note saved before abstracts existed has none, and its first sentence
 * stands in for one — that fallback keeps every old file readable, and costs
 * nothing on notes written since.
 *
 * It is registered as a DSH prompt *context*, not a system-prompt section.
 * The agent loop records a context's text in the conversation only when it
 * changed (or compaction removed it), so an unchanged index costs nothing on
 * later turns and a change never invalidates the cached system prompt.
 * The body itself stays on disk until read_memory asks for it, a part at a
 * time: the index/body split of Claude Code's MEMORY.md, with a hard cap.
 *
 * Three sections, narrowest first: this conversation, this workspace, and
 * everything. This conversation keeps at least half the budget and each of the
 * other two at least a quarter, so a large global list can never push this
 * session's own notes out of the prompt.
 *
 * @module dsh-session-memory/context
 */

import { SCOPES, flatten } from './note.js'

const HEAD = 'Memory notes saved with dsh-session-memory. s-ids belong to this session, w-ids to every session in this workspace, g-ids to every session. Each line is a note id, a title, and its abstract; read_memory with the id gives the whole note, a long one in parts — trust the abstract to know what a note is about, and read the note before relying on the detail.'

/** The least share of the body budget each scope keeps. */
const SHARE = { session: 0.5, workspace: 0.25, global: 0.25 }

/** A sentence end that is not a decimal point. */
const SENTENCE_END = /[.!?。！？…](?!\d)/u

/**
 * The first sentence of a body, at most `limit` characters: what stands in for
 * the abstract of a note that was written before abstracts existed. A sentence
 * that ends inside the budget beats a cut one, but a two-word opener ("Done.")
 * says nothing, so a stop too early to mean anything is ignored.
 */
export function openingSentence(text, limit) {
  const flat = flatten(text)
  if (flat === '' || limit <= 0) return ''
  if (flat.length <= limit) return flat
  const head = flat.slice(0, limit)
  const stop = SENTENCE_END.exec(head)
  if (stop !== null && stop.index >= 24) return head.slice(0, stop.index + 1)
  return `${head.replace(/\s+\S*$/u, '')}…`
}

/**
 * One note as an index line: id, title, tags, then the abstract as written.
 * @param {{id: string, title: string, abstract?: string, tags?: string[], content?: string}} note
 * @param {number} previewChars - how much first sentence stands in for a missing abstract.
 */
export function indexLine(note, previewChars) {
  const tags = note.tags?.length > 0 ? ` [${note.tags.join(', ')}]` : ''
  const summary = typeof note.abstract === 'string' && note.abstract !== '' ? note.abstract : openingSentence(note.content, previewChars)
  return `- ${note.id} ${note.title}${tags}${summary === '' ? '' : ` — ${summary}`}`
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
