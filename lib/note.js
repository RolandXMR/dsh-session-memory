/**
 * One memory note on disk: a Markdown file with a small front matter block.
 *
 *     ---
 *     id: "w3"
 *     title: "Build with pnpm, never npm"
 *     abstract: "The web shell is built with pnpm; npm install rewrites the lockfile and breaks the dev server."
 *     tags: ["tooling"]
 *     created: "2026-12-10T06:20:00.000Z"
 *     updated: "2026-12-10T06:31:12.000Z"
 *     createdBy: "agent"
 *     createdByName: "Refine Plugin"
 *     updatedBy: "user"
 *     session: "session-…"
 *     workspace: "/Users/me/Desktop/proj"
 *     sum: "6a1f0c3d9b7e2450"
 *     ---
 *
 *     The body, as plain Markdown.
 *
 * A note has three parts. `title` is a short label, sized for a card in the
 * side panel. `abstract` is the note as one paragraph — what it answers — and
 * is what the prompt's index shows in full, one line per note. `content` is
 * the note itself and has no length limit: it is shown only in part per
 * read_memory call. The title and the abstract are checked against
 * `maxTitleChars` and `maxAbstractChars` when a note is written or edited; the
 * index then prints the abstract as it stands, with no further truncation.
 *
 * `session` and `workspace` say where the note came from: the conversation that
 * wrote it, and — for a workspace note — the folder whose sessions share it.
 *
 * Every front-matter value is written as JSON, which is also valid YAML, so a
 * person can open and edit the file in any editor and the parser stays tiny.
 * A hand-written bare value (`title: Build with pnpm`) is read as text, and a
 * bare comma list as tags.
 *
 * Each side of a note also says who did it: `createdBy` and `updatedBy` hold the
 * kind of writer — `agent`, `user`, or `unknown` — and `createdByName` and
 * `updatedByName` hold the name the writing agent went by, when it had one: a
 * session title, or a subagent's name. A file whose `sum` no longer matches its
 * own text was changed outside this plugin, so its last change reads as
 * `unknown`: the plugin never saw who made it.
 *
 * @module dsh-session-memory/note
 */

import { createHash } from 'node:crypto'

/** The scopes a note can live in, narrowest first. */
export const SCOPES = ['session', 'workspace', 'global']

/** Note ids: `s<n>` session, `w<n>` workspace, `g<n>` global. */
export const ID_PATTERN = /^([swg])([1-9][0-9]{0,6})$/u

/** The prefix each scope's ids carry. */
const PREFIX = { session: 's', workspace: 'w', global: 'g' }

/** How a scope reads after "no note w2": where the reader looked for it. */
export const WHERE = { session: ' in this session', workspace: ' in this workspace', global: '' }

/** The scope a note id belongs to, or undefined for a malformed id. */
export function scopeOfId(id) {
  const match = ID_PATTERN.exec(String(id ?? '').trim())
  if (match === null) return undefined
  return SCOPES.find(scope => PREFIX[scope] === match[1])
}

/** The number in a note id. */
export function numberOfId(id) {
  const match = ID_PATTERN.exec(String(id ?? '').trim())
  return match === null ? 0 : Number(match[2])
}

/** The id prefix of a scope: s, w, or g (an unknown scope counts as session). */
export function prefixOf(scope) {
  return PREFIX[scope] ?? 's'
}

const KEYS = ['id', 'title', 'abstract', 'tags', 'created', 'updated', 'createdBy', 'createdByName', 'updatedBy', 'updatedByName', 'session', 'workspace', 'sum']

/** Who wrote a note, when nothing in the file says: not the panel, and not an agent this plugin saw. */
export const UNKNOWN_AUTHOR = 'unknown'

/** The body as the file stores it: the text a person reads, without the blank line the front matter leaves. */
export function bodyOf(note) {
  return String(note.content ?? '').replace(/^\n+/u, '').replace(/\s+$/u, '')
}

/**
 * A digest of what a note says — title, abstract, tags, and body — so a change
 * the plugin did not make shows up as one: it rewrites `sum` on every save,
 * and a file whose text no longer hashes to it was edited by hand.
 */
export function sumOf(note) {
  const text = [String(note.title ?? '').trim(), flatten(note.abstract), cleanTags(note.tags).join(','), bodyOf(note)].join('\u0000')
  return createHash('sha1').update(text, 'utf8').digest('hex').slice(0, 16)
}

/** One paragraph of plain text: every run of whitespace collapsed to one space. */
export function flatten(text) {
  return String(text ?? '').replace(/\s+/gu, ' ').trim()
}

/**
 * Serialize a note to Markdown.
 * @param {{id: string, title: string, abstract?: string, tags?: string[], created: string, updated: string, createdBy?: string, updatedBy?: string, session?: string, content: string}} note
 */
export function formatNote(note) {
  const lines = ['---']
  for (const key of KEYS) {
    // The digest always describes the text being written, never a stale one a
    // caller carried over from a note it read.
    const value = key === 'sum' ? sumOf(note) : note[key]
    if (value === undefined || value === null) continue
    if (key === 'tags' && (!Array.isArray(value) || value.length === 0)) continue
    if (key === 'abstract' && String(value).trim() === '') continue
    lines.push(`${key}: ${JSON.stringify(value)}`)
  }
  lines.push('---', '')
  return `${lines.join('\n')}\n${bodyOf(note)}\n`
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
  const abstract = flatten(fields.abstract)
  const note = {
    id: fallback.id,
    title: (fields.title ?? '').trim() || firstLine.replace(/^#+\s*/u, '').slice(0, 120) || fallback.id,
    ...(abstract === '' ? {} : { abstract }),
    tags: fields.tags ?? [],
    created: fields.created ?? fallback.mtime,
    updated: fields.updated ?? fallback.mtime,
    // A note with no author of its own was not written by the panel and was
    // not written through a tool: who wrote it is simply not known.
    createdBy: fields.createdBy ?? UNKNOWN_AUTHOR,
    ...(fields.createdByName === undefined ? {} : { createdByName: fields.createdByName }),
    updatedBy: fields.updatedBy ?? fields.createdBy ?? UNKNOWN_AUTHOR,
    ...(fields.updatedByName === undefined ? {} : { updatedByName: fields.updatedByName }),
    ...(fields.session === undefined ? {} : { session: fields.session }),
    ...(fields.workspace === undefined ? {} : { workspace: fields.workspace }),
    content,
  }
  // A note this plugin wrote carries the digest of its own text. When the text
  // no longer hashes to it, someone edited the file directly: the change
  // stands, but who made it is not knowable, and the file's own timestamp is
  // when it happened.
  if (typeof fields.sum === 'string' && fields.sum !== sumOf(note)) {
    note.updated = fallback.mtime
    note.updatedBy = UNKNOWN_AUTHOR
    delete note.updatedByName
  }
  return note
}
