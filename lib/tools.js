/**
 * The four memory tools: write_memory, edit_memory, read_memory, delete_memory.
 *
 * Each returns a short text the model reads, and a structured value the
 * transcript can show. Scope is a parameter, not a second set of tools: the
 * id prefix (s, w, or g) already says where a note lives, so only
 * write_memory and a move in edit_memory ever name a scope.
 *
 * @module dsh-session-memory/tools
 */

import { MemoryError } from './store.js'
import { indexLine } from './context.js'
import { searchNotes } from './similar.js'
import { SCOPES, WHERE, scopeOfId } from './note.js'

function parameters(spec) {
  const properties = {}
  const required = []
  for (const [key, node] of Object.entries(spec)) {
    const { required: isRequired, ...schema } = node
    properties[key] = schema
    if (isRequired === true) required.push(key)
  }
  return { type: 'object', additionalProperties: false, properties, ...(required.length === 0 ? {} : { required }) }
}

/** Most ids one read_memory or delete_memory call handles. */
const MAX_IDS = 50

/** Split "s1, g2 s3" into ids. */
export function idList(value) {
  const raw = Array.isArray(value) ? value.join(',') : String(value ?? '')
  return [...new Set(raw.split(/[\s,;]+/u).map(item => item.trim()).filter(Boolean))]
}

/**
 * Who last changed a note, as the model reads it: the agent's name when it had
 * one, the person ("user"), or "unknown" for a file this plugin never wrote.
 */
export function authorName(note) {
  if (typeof note.updatedByName === 'string' && note.updatedByName !== '') return note.updatedByName
  return note.updatedBy ?? 'unknown'
}

function skipped(ids) {
  return `Not handled, past the first ${MAX_IDS} ids: ${ids.slice(MAX_IDS).join(', ')}. Call again with these.`
}

function quoted(note) {
  return `${note.id} "${note.title}"`
}

/**
 * A note as read_memory shows it: the abstract, then the whole body — or, for
 * a body longer than `limit` characters, the part from `offset` on, with where
 * to read next. Only the body is measured against the limit; the abstract is
 * short by construction.
 */
export function noteText(note, offset, limit) {
  const tags = note.tags?.length > 0 ? `\ntags: ${note.tags.join(', ')}` : ''
  const abstract = typeof note.abstract === 'string' && note.abstract !== '' ? `\n${note.abstract}` : ''
  const head = `## ${note.id} · ${note.title}\nscope: ${note.scope} · updated ${note.updated} by ${authorName(note)}${tags}${abstract}`
  const body = note.content
  if (offset > 0 && offset >= body.length) return `${head}\n\n(The body has ${body.length} characters; offset ${offset} is past its end.)`
  let end = limit > 0 ? Math.min(body.length, offset + limit) : body.length
  if (offset === 0 && end === body.length) return `${head}\n\n${body}`
  // Never cut a surrogate pair in half.
  if (end < body.length && /[\ud800-\udbff]/u.test(body[end - 1])) end -= 1
  const next = end < body.length ? ` read_memory with id "${note.id}" and offset ${end} continues.` : ''
  return `${head}\n\n${offset > 0 ? '…' : ''}${body.slice(offset, end)}${end < body.length ? '…' : ''}\n\n(Characters ${offset}–${end} of ${body.length}.${next})`
}

/** A tool whose model-facing output is the `text` field of its value. */
function tool({ name, description, params, run }) {
  return {
    name,
    description,
    parameters: parameters(params),
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? JSON.stringify(value)) }],
    },
    execute: async (args, exec) => {
      try {
        return await run(args ?? {}, exec)
      } catch (error) {
        if (error instanceof MemoryError) return { ok: false, text: `Not done: ${error.message}` }
        throw error
      }
    },
  }
}

/**
 * @param {{store: import('./store.js').MemoryStore, originOf: (exec: any) => {session?: string, workspace?: string}, config: any}} deps
 */
export function createTools({ store, originOf, identityOf, config }) {
  const scopeParam = { type: 'string', enum: ['session', 'workspace', 'global'] }
  // readChars 0 means "the whole body": the model should not be told it gets
  // "at most 0 characters" per call.
  const readBody = config.readChars > 0
    ? `at most ${config.readChars} characters of body per call, so a longer note comes in parts`
    : 'the whole body, however long'
  const readAt = config.readChars > 0
    ? `With id: start each body at this character, to continue a note longer than ${config.readChars} characters.`
    : 'With id: start each body at this character.'
  /** Who this call comes from, as the note and the activity log record it. */
  const whoOf = exec => {
    const whose = identityOf?.(exec) ?? {}
    const origin = originOf(exec)
    return { actor: 'agent', session: whose.session ?? origin.agentSession ?? origin.session, name: whose.name }
  }
  /** The same, as a read-only log line: the writing session and the name it goes by. */
  const logged = exec => {
    const who = whoOf(exec)
    return { actor: 'agent', ...(who.session === undefined ? {} : { authorSession: who.session }), ...(who.name === undefined ? {} : { author: who.name }) }
  }
  return [
    tool({
      name: 'write_memory',
      description: 'Save a reusable fact that improves a later action and is costly to rediscover, or a fact the user explicitly asks to remember. Skip routine progress, completion reports, and live job state. Returns the new id and similar notes.',
      params: {
        scope: { ...scopeParam, required: true, description: 'Use the narrowest audience: session for reusable task constraints; workspace for project rules shared in this exact folder; global for stable preferences or facts useful across unrelated projects. Project facts and corrections do not automatically belong in global.' },
        title: { type: 'string', required: true, description: `A short label of a few words, naming the fact; at most ${config.maxTitleChars} characters.` },
        abstract: { type: 'string', required: true, description: `The note in one or two sentences: what it answers, decides, or warns about — not what it is about. Every session in scope sees this line in its prompt, so it must carry the point on its own; at most ${config.maxAbstractChars} characters. Do not restate the title.` },
        content: { type: 'string', required: true, description: 'A concise actionable fact with necessary conditions, commands, or source pointers. Keep one topic; leave progress logs, receipts, and long evidence in their source.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional short labels, at most 8.' },
      },
      run: async (args, exec) => {
        const origin = originOf(exec)
        const scope = SCOPES.includes(args.scope) ? args.scope : 'session'
        if (String(args.abstract ?? '').trim() === '') return { ok: false, text: 'Not done: abstract is required. Write one or two sentences saying what this note answers — that line is what every session in scope sees in its prompt.' }
        const { note, similar } = await store.create(scope, origin, { title: args.title, abstract: args.abstract, content: args.content, tags: args.tags }, whoOf(exec))
        const lines = [`Saved ${quoted(note)} as a ${scope} note.`]
        if (similar.length > 0) {
          lines.push('These notes look alike. If the new note repeats one, merge them with edit_memory and delete the extra:')
          for (const item of similar) lines.push(`- ${item.id} "${item.title}" (${item.scope})`)
        }
        return { ok: true, id: note.id, scope, similar, text: lines.join('\n') }
      },
    }),
    tool({
      name: 'edit_memory',
      description: 'Update an existing note when its reusable fact changes, or move it to the appropriate audience. Replace stale content rather than appending progress checkpoints.',
      params: {
        id: { type: 'string', required: true, description: 'Note id, such as s3, w7, or g12.' },
        title: { type: 'string', description: 'New title.' },
        abstract: { type: 'string', description: `New abstract, replacing the old one; at most ${config.maxAbstractChars} characters. Pass "" to clear it. Rewrite it whenever the body no longer says what the old one did.` },
        content: { type: 'string', description: 'New body; replaces the whole body.' },
        append: { type: 'string', description: 'A paragraph added to the end of the body.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'New tags; replaces the old ones. [] clears them.' },
        scope: { ...scopeParam, description: 'Move the note to this scope after the other changes; it gets a new id there.' },
      },
      run: async (args, exec) => {
        const origin = originOf(exec)
        const id = String(args.id ?? '').trim()
        const patch = { title: args.title, abstract: args.abstract, content: args.content, append: args.append, tags: args.tags ?? undefined }
        const hasPatch = Object.values(patch).some(value => value !== undefined)
        const target = SCOPES.includes(args.scope) ? args.scope : undefined
        if (!hasPatch && target === undefined) {
          return { ok: false, text: 'Not done: give title, abstract, content, append, tags, or scope to change.' }
        }
        const { note, changed, from, notMoved } = await store.edit(id, origin, patch, target, whoOf(exec))
        const before = from ?? note
        const lines = []
        if (changed.length > 0) lines.push(`Updated ${quoted(before)}: ${changed.join(', ')}.`)
        else if (hasPatch) lines.push(`${quoted(before)} already says that; nothing changed.`)
        if (from !== undefined) lines.push(`Moved ${from.id} to ${target} memory as ${note.id}.`)
        else if (notMoved !== undefined) lines.push(`Not moved: ${notMoved.message}`)
        else if (target !== undefined && !hasPatch) lines.push(`${quoted(note)} is already a ${target} note; nothing changed.`)
        // The abstract is what the prompt shows, so a note whose body moved on
        // without it is the one way memory can start lying. Say so last.
        if (args.abstract === undefined && (changed.includes('content') || changed.includes('title'))) {
          lines.push(note.abstract === undefined
            ? `Note ${note.id} has no abstract; pass abstract to add one, or the prompt shows its first sentence instead.`
            : 'The abstract is unchanged. If the body no longer says what it said, pass abstract to rewrite it.')
        }
        return { ok: notMoved === undefined, id: note.id, scope: note.scope, text: lines.join('\n') }
      },
    }),
    tool({
      name: 'read_memory',
      description: `List memory notes, search them, or read them (a long body in parts). Without id: matching notes with ids, titles, and abstracts, newest first. With id: the abstract and the body — ${readBody}.`,
      params: {
        id: { type: 'string', description: 'Read these notes: one id, or several separated by commas.' },
        offset: { type: 'integer', description: readAt },
        query: { type: 'string', description: 'Words to look for in titles, abstracts, bodies, and tags.' },
        scope: { type: 'string', enum: ['session', 'workspace', 'global', 'all'], description: 'Default all.' },
        limit: { type: 'integer', description: 'Most notes listed. Default 30.' },
      },
      run: async (args, exec) => {
        const origin = originOf(exec)
        const ids = idList(args.id)
        if (ids.length > 0) {
          const found = []
          const missing = []
          for (const id of ids.slice(0, MAX_IDS)) {
            const note = scopeOfId(id) === undefined ? undefined : store.get(id, origin)
            if (note === undefined) missing.push(id)
            else found.push(note)
          }
          if (config.logReads && found.length > 0) store.log(origin.session, { op: 'read', ids: found.map(note => note.id), ...logged(exec) })
          const offset = Number.isInteger(args.offset) && args.offset > 0 ? args.offset : 0
          const parts = found.map(note => noteText(note, offset, config.readChars))
          if (missing.length > 0) parts.push(`No note ${missing.map(id => `${id}${WHERE[scopeOfId(id)] ?? ''}`).join(', ')}.`)
          if (ids.length > MAX_IDS) parts.push(skipped(ids))
          return { ok: found.length > 0, ids: found.map(note => note.id), text: parts.join('\n\n') }
        }
        const scope = SCOPES.includes(args.scope) ? args.scope : 'all'
        const limit = Number.isInteger(args.limit) && args.limit > 0 ? Math.min(args.limit, 200) : 30
        const pools = SCOPES.filter(name => scope === 'all' || scope === name).flatMap(name => store.list(name, origin))
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        const matched = query === '' ? pools : searchNotes(query, pools)
        const shown = matched.slice(0, limit)
        if (config.logReads) store.log(origin.session, { op: 'list', scope, count: matched.length, ...(query === '' ? {} : { query }), ...logged(exec) })
        if (shown.length === 0) {
          const where = scope === 'all' ? 'memory' : `${scope} memory`
          return { ok: true, count: 0, text: query === '' ? `No notes in ${where} yet.` : `No note in ${where} matches "${query}".` }
        }
        const lines = shown.map(note => `${indexLine(note, config.previewChars)} (${note.scope}, ${note.updated.slice(0, 10)})`)
        if (matched.length > shown.length) lines.push(`(${matched.length - shown.length} more; raise limit or narrow the query)`)
        return { ok: true, count: matched.length, text: lines.join('\n') }
      },
    }),
    tool({
      name: 'delete_memory',
      description: 'Delete memory notes that are wrong, outdated, or merged into another note. A person can still restore them from the trash folder.',
      params: {
        id: { type: 'string', required: true, description: 'One id, or several separated by commas.' },
      },
      run: async (args, exec) => {
        const origin = originOf(exec)
        const ids = idList(args.id)
        if (ids.length === 0) return { ok: false, text: 'Not done: id is empty.' }
        const done = []
        const problems = []
        for (const id of ids.slice(0, MAX_IDS)) {
          try {
            const note = await store.remove(id, origin, whoOf(exec))
            done.push(note)
          } catch (error) {
            if (!(error instanceof MemoryError)) throw error
            problems.push(error.message)
          }
        }
        const lines = []
        if (done.length > 0) lines.push(`Deleted ${done.map(quoted).join(', ')}.`)
        lines.push(...problems)
        if (ids.length > MAX_IDS) lines.push(skipped(ids))
        return { ok: done.length > 0, ids: done.map(note => note.id), text: lines.join('\n') }
      },
    }),
  ]
}
