/**
 * One memory note on disk: a Markdown file with a small front matter block.
 *
 *     ---
 *     id: "s3"
 *     title: "Build with pnpm, never npm"
 *     tags: ["tooling"]
 *     created: "2026-12-10T06:20:00.000Z"
 *     updated: "2026-12-10T06:31:12.000Z"
 *     createdBy: "agent"
 *     updatedBy: "user"
 *     session: "session-…"
 *     ---
 *
 *     The body, as plain Markdown.
 *
 * Every front-matter value is written as JSON, which is also valid YAML, so a
 * person can open and edit the file in any editor and the parser stays tiny.
 * A hand-written bare value (`title: Build with pnpm`) is read as text, and a
 * bare comma list as tags.
 *
 * @module dsh-session-memory/note
 */

/** Note ids: `s<n>` for session notes, `g<n>` for global notes. */
export const ID_PATTERN = /^([sg])([1-9][0-9]{0,6})$/u

/** The scope a note id belongs to, or undefined for a malformed id. */
export function scopeOfId(id) {
  const match = ID_PATTERN.exec(String(id ?? '').trim())
  if (match === null) return undefined
  return match[1] === 's' ? 'session' : 'global'
}

/** The number in a note id. */
export function numberOfId(id) {
  const match = ID_PATTERN.exec(String(id ?? '').trim())
  return match === null ? 0 : Number(match[2])
}

/** The id prefix of a scope. */
export function prefixOf(scope) {
  return scope === 'global' ? 'g' : 's'
}

const KEYS = ['id', 'title', 'tags', 'created', 'updated', 'createdBy', 'updatedBy', 'session']

/**
 * Serialize a note to Markdown.
 * @param {{id: string, title: string, tags?: string[], created: string, updated: string, createdBy?: string, updatedBy?: string, session?: string, content: string}} note
 */
export function formatNote(note) {
  const lines = ['---']
  for (const key of KEYS) {
    const value = note[key]
    if (value === undefined || value === null) continue
    if (key === 'tags' && (!Array.isArray(value) || value.length === 0)) continue
    lines.push(`${key}: ${JSON.stringify(value)}`)
  }
  lines.push('---', '')
  const body = String(note.content ?? '').replace(/\s+$/u, '')
  return `${lines.join('\n')}\n${body}\n`
}

function readValue(key, raw) {
  const text = raw.trim()
  let value
  try {
    value = JSON.parse(text)
  } catch {
    value = text
  }
  if (key === 'tags') return cleanTags(typeof value === 'string' ? value.replace(/^\[|\]$/gu, '') : value)
  return typeof value === 'string' ? value : String(value)
}

/**
 * Tags from an array or a comma-separated string: trimmed, blanks and
 * duplicates dropped, at most 8 tags of 32 characters.
 */
export function cleanTags(tags) {
  const list = typeof tags === 'string' ? tags.split(',') : Array.isArray(tags) ? tags : []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const tag = String(item ?? '').trim().replace(/^["'#]+|["']+$/gu, '').slice(0, 32)
    if (tag === '' || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    out.push(tag)
    if (out.length === 8) break
  }
  return out
}

/**
 * Parse a note file. Missing fields fall back to `fallback` (the file name's
 * id and its modification time), so a note a person wrote by hand with no
 * front matter at all still reads.
 * @param {string} text
 * @param {{id: string, mtime: string}} fallback
 */
export function parseNote(text, fallback) {
  const source = String(text ?? '').replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n')
  const fields = {}
  let body = source
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/u.exec(source)
  if (match !== null) {
    for (const line of match[1].split('\n')) {
      const pair = /^([A-Za-z][A-Za-z0-9_]*)\s*:\s?(.*)$/u.exec(line)
      if (pair === null || !KEYS.includes(pair[1])) continue
      fields[pair[1]] = readValue(pair[1], pair[2])
    }
    body = source.slice(match[0].length)
  }
  const content = body.replace(/^\n+/u, '').replace(/\s+$/u, '')
  const firstLine = content.split('\n').find(line => line.trim() !== '') ?? ''
  return {
    id: fallback.id,
    title: (fields.title ?? '').trim() || firstLine.replace(/^#+\s*/u, '').slice(0, 120) || fallback.id,
    tags: fields.tags ?? [],
    created: fields.created ?? fallback.mtime,
    updated: fields.updated ?? fallback.mtime,
    createdBy: fields.createdBy ?? 'user',
    updatedBy: fields.updatedBy ?? fields.createdBy ?? 'user',
    ...(fields.session === undefined ? {} : { session: fields.session }),
    content,
  }
}
