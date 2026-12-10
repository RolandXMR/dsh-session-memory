/**
 * The four memory tools: write_memory, edit_memory, read_memory, delete_memory.
 *
 * Each returns a short text the model reads, and a structured value the
 * transcript can show. Scope is a parameter, not a second set of tools: the
 * id prefix (s/g) already says where a note lives, so only write_memory and
 * a move in edit_memory ever name a scope.
 *
 * @module dsh-session-memory/tools
 */

import { MemoryError } from './store.js'
import { indexLine } from './context.js'
import { searchNotes } from './similar.js'
import { scopeOfId } from './note.js'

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

function skipped(ids) {
  return `Not handled, past the first ${MAX_IDS} ids: ${ids.slice(MAX_IDS).join(', ')}. Call again with these.`
}

function quoted(note) {
  return `${note.id} "${note.title}"`
}

/**
 * A note as read_memory shows it: the whole body, or — for a body longer than
 * `limit` characters — the part from `offset` on, with where to read next.
 */
export function noteText(note, offset, limit) {
  const tags = note.tags?.length > 0 ? `\ntags: ${note.tags.join(', ')}` : ''
  const head = `## ${note.id} · ${note.title}\nscope: ${note.scope} · updated ${note.updated} by ${note.updatedBy}${tags}`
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
 * @param {{store: import('./store.js').MemoryStore, ownerOf: (exec: any) => {owner: string|undefined, session: string|undefined}, config: any}} deps
 */
export function createTools({ store, ownerOf, config }) {
  const scopeParam = { type: 'string', enum: ['session', 'global'] }
  return [
    tool({
      name: 'write_memory',
      description: 'Save a new memory note. Session notes belong to this conversation only; global notes are seen by every session. Returns the new id and any existing notes that look alike.',
      params: {
        scope: { ...scopeParam, required: true, description: 'session: useful only for this conversation. global: true for future sessions too (user preferences, stable project facts).' },
        title: { type: 'string', required: true, description: `One line naming the fact; at most ${config.maxTitleChars} characters.` },
        content: { type: 'string', required: true, description: 'The fact, decision, or preference, readable without this conversation. Saved whole, with no length limit; keep it to one topic.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional short labels, at most 8.' },
      },
      run: async (args, exec) => {
        const { owner, session } = ownerOf(exec)
        const scope = args.scope === 'global' ? 'global' : 'session'
        const { note, similar } = await store.create(scope, owner, { title: args.title, content: args.content, tags: args.tags }, { actor: 'agent', session })
        store.log(owner, { op: 'write', id: note.id, scope, title: note.title, actor: 'agent' })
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
      description: 'Change a memory note in place, or move it between session and global memory.',
      params: {
        id: { type: 'string', required: true, description: 'Note id, such as s3 or g12.' },
        title: { type: 'string', description: 'New title.' },
        content: { type: 'string', description: 'New body; replaces the whole body.' },
        append: { type: 'string', description: 'A paragraph added to the end of the body.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'New tags; replaces the old ones. [] clears them.' },
        scope: { ...scopeParam, description: 'Move the note to this scope after the other changes; it gets a new id there.' },
      },
      run: async (args, exec) => {
        const { owner, session } = ownerOf(exec)
        const id = String(args.id ?? '').trim()
        const patch = { title: args.title, content: args.content, append: args.append, tags: args.tags ?? undefined }
        const hasPatch = Object.values(patch).some(value => value !== undefined)
        const target = args.scope === 'global' || args.scope === 'session' ? args.scope : undefined
        if (!hasPatch && target === undefined) {
          return { ok: false, text: 'Not done: give title, content, append, tags, or scope to change.' }
        }
        const lines = []
        let note = store.require(id, owner)
        if (target === note.scope && !hasPatch) {
          return { ok: true, id: note.id, scope: note.scope, text: `${quoted(note)} is already a ${target} note; nothing changed.` }
        }
        if (hasPatch) {
          const result = await store.update(id, owner, patch, { actor: 'agent', session })
          note = result.note
          if (result.changed.length > 0) {
            store.log(owner, { op: 'edit', id: note.id, scope: note.scope, title: note.title, fields: result.changed, actor: 'agent' })
            lines.push(`Updated ${quoted(note)}: ${result.changed.join(', ')}.`)
          } else {
            lines.push(`${quoted(note)} already says that; nothing changed.`)
          }
        }
        if (target !== undefined && target !== note.scope) {
          try {
            const moved = await store.move(note.id, owner, target, { actor: 'agent', session })
            store.log(owner, { op: 'move', id: moved.note.id, from: moved.from.id, scope: target, title: moved.note.title, actor: 'agent' })
            lines.push(`Moved ${moved.from.id} to ${target} memory as ${moved.note.id}.`)
            note = moved.note
          } catch (error) {
            // The edit above is already saved; say so instead of reporting the whole call as not done.
            if (!(error instanceof MemoryError) || lines.length === 0) throw error
            lines.push(`Not moved: ${error.message}`)
            return { ok: false, id: note.id, scope: note.scope, text: lines.join('\n') }
          }
        }
        return { ok: true, id: note.id, scope: note.scope, text: lines.join('\n') }
      },
    }),
    tool({
      name: 'read_memory',
      description: 'List memory notes, search them, or read them (a long body in parts). Without id: matching notes with ids, titles, and previews, newest first.',
      params: {
        id: { type: 'string', description: 'Read these notes: one id, or several separated by commas.' },
        offset: { type: 'integer', description: `With id: start each body at this character, to continue a note longer than ${config.readChars} characters.` },
        query: { type: 'string', description: 'Words to look for in titles, bodies, and tags.' },
        scope: { type: 'string', enum: ['session', 'global', 'all'], description: 'Default all.' },
        limit: { type: 'integer', description: 'Most notes listed. Default 30.' },
      },
      run: async (args, exec) => {
        const { owner } = ownerOf(exec)
        const ids = idList(args.id)
        if (ids.length > 0) {
          const found = []
          const missing = []
          for (const id of ids.slice(0, MAX_IDS)) {
            const note = scopeOfId(id) === undefined ? undefined : store.get(id, owner)
            if (note === undefined) missing.push(id)
            else found.push(note)
          }
          if (config.logReads && found.length > 0) store.log(owner, { op: 'read', ids: found.map(note => note.id), actor: 'agent' })
          const offset = Number.isInteger(args.offset) && args.offset > 0 ? args.offset : 0
          const parts = found.map(note => noteText(note, offset, config.readChars))
          if (missing.length > 0) parts.push(`No note ${missing.join(', ')}${missing.some(id => scopeOfId(id) === 'session') ? ' in this session' : ''}.`)
          if (ids.length > MAX_IDS) parts.push(skipped(ids))
          return { ok: found.length > 0, ids: found.map(note => note.id), text: parts.join('\n\n') }
        }
        const scope = args.scope === 'session' || args.scope === 'global' ? args.scope : 'all'
        const limit = Number.isInteger(args.limit) && args.limit > 0 ? Math.min(args.limit, 200) : 30
        const pools = []
        if (scope !== 'global') pools.push(...store.list('session', owner))
        if (scope !== 'session') pools.push(...store.list('global'))
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        const matched = query === '' ? pools : searchNotes(query, pools)
        const shown = matched.slice(0, limit)
        if (config.logReads) store.log(owner, { op: 'list', scope, count: matched.length, ...(query === '' ? {} : { query }), actor: 'agent' })
        if (shown.length === 0) {
          const where = scope === 'all' ? 'session or global memory' : `${scope} memory`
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
        const { owner } = ownerOf(exec)
        const ids = idList(args.id)
        if (ids.length === 0) return { ok: false, text: 'Not done: id is empty.' }
        const done = []
        const problems = []
        for (const id of ids.slice(0, MAX_IDS)) {
          try {
            const note = await store.remove(id, owner)
            store.log(owner, { op: 'delete', id: note.id, scope: note.scope, title: note.title, actor: 'agent' })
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
