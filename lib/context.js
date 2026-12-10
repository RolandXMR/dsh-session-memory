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
 * @module dsh-session-memory/context
 */

const HEAD = 'Memory notes saved with dsh-session-memory. s-ids belong to this session; g-ids are global, shared by every session. Each line is a title and the start of the note; read_memory with the id gives the full text, a long note in parts.'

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
 * The index text for a session, or '' when there is nothing to show (an
 * empty context contributes nothing to the prompt). The whole text fits in
 * `promptChars`; only the heading and the two counts are shown regardless.
 * @param {object[]} sessionNotes - newest first.
 * @param {object[]} globalNotes - newest first.
 * @param {{promptChars: number, previewChars: number}} options
 */
export function renderIndex(sessionNotes, globalNotes, { promptChars, previewChars }) {
  if (promptChars <= 0 || (sessionNotes.length === 0 && globalNotes.length === 0)) return ''
  const groups = [['session', sessionNotes], ['global', globalNotes]].filter(([, notes]) => notes.length > 0)
  // The frame — heading, section titles, and a "not listed" line for each
  // section in case it overflows — comes off the budget first.
  const frame = HEAD.length + groups.reduce((sum, [name, notes]) => sum + size(section(name, notes, [])), 0)
  const budget = Math.max(0, promptChars - frame)
  const sessionLines = sessionNotes.map(note => indexLine(note, previewChars))
  const globalLines = globalNotes.map(note => indexLine(note, previewChars))
  // This conversation's own notes come first; the global list keeps at least
  // two fifths of the budget whenever it needs that much.
  const sessionBudget = Math.max(budget - Math.min(size(globalLines), Math.floor(budget * 0.4)), Math.floor(budget * 0.6))
  const session = fill(sessionLines, sessionBudget)
  const kept = { session: session.kept, global: fill(globalLines, budget - session.used).kept }
  return [HEAD, ...groups.flatMap(([name, notes]) => section(name, notes, kept[name]))].join('\n')
}
