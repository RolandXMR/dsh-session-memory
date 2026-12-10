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

const HEAD = 'Memory notes saved with dsh-session-memory. s-ids belong to this session; g-ids are global, shared by every session. Each line is a title and the start of the note; read_memory with the id gives the full text.'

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
  return kept
}

/**
 * The index text for a session, or '' when there is nothing to show (an
 * empty context contributes nothing to the prompt).
 * @param {object[]} sessionNotes - newest first.
 * @param {object[]} globalNotes - newest first.
 * @param {{promptChars: number, previewChars: number}} options
 */
export function renderIndex(sessionNotes, globalNotes, { promptChars, previewChars }) {
  if (promptChars <= 0 || (sessionNotes.length === 0 && globalNotes.length === 0)) return ''
  const budget = Math.max(200, promptChars - HEAD.length)
  const sessionLines = sessionNotes.map(note => indexLine(note, previewChars))
  const globalLines = globalNotes.map(note => indexLine(note, previewChars))
  const globalSize = globalLines.reduce((sum, line) => sum + line.length + 1, 0)
  // This conversation's own notes come first; the global list keeps at least
  // two fifths of the budget whenever it needs that much.
  const sessionBudget = Math.max(budget - Math.min(globalSize, Math.floor(budget * 0.4)), Math.floor(budget * 0.6))
  const keptSession = fill(sessionLines, sessionBudget)
  const usedSession = keptSession.reduce((sum, line) => sum + line.length + 1, 0)
  const keptGlobal = fill(globalLines, budget - usedSession)
  const parts = [HEAD]
  if (sessionNotes.length > 0) {
    parts.push('', `Session notes (${sessionNotes.length}):`, ...keptSession)
    const hidden = sessionNotes.length - keptSession.length
    if (hidden > 0) parts.push(`(${hidden} older session note${hidden === 1 ? '' : 's'} not listed; read_memory scope "session" lists all)`)
  }
  if (globalNotes.length > 0) {
    parts.push('', `Global notes (${globalNotes.length}):`, ...keptGlobal)
    const hidden = globalNotes.length - keptGlobal.length
    if (hidden > 0) parts.push(`(${hidden} older global note${hidden === 1 ? '' : 's'} not listed; read_memory scope "global" lists all)`)
  }
  return parts.join('\n')
}
