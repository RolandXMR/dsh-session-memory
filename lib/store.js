/**
 * The memory store: plain files under one hidden home directory.
 *
 *     ~/.dsh-session-memory/
 *       global/                       g1.md g2.md …   notes every session sees
 *       workspaces/<workspace-path>/  w1.md w2.md …   notes of one folder's sessions
 *       sessions/<session-id>/        s1.md s2.md …   notes of one conversation
 *                 activity.jsonl                      what happened to memory there
 *       .trash/global/ , .trash/workspaces/<path>/ , .trash/sessions/<session-id>/
 *                                                  deleted notes, recoverable
 *
 * A scope is addressed by an *origin*: the conversation the caller belongs to
 * and the workspace it runs in, `{ session, workspace }`. The session scope
 * uses the first, the workspace scope the second, and the global scope neither.
 *
 * One Markdown file per note (see note.js), so a person can read, grep, edit,
 * or back up memory with ordinary tools. A write goes to a temporary file and
 * is renamed into place; a new note's file is created exclusively, so two
 * Harness processes never claim the same id. Writes to one directory are
 * serialized inside this process. Every change is recorded in the owning
 * session's activity log, with the actor (agent or user) its `meta` names.
 *
 * @module dsh-session-memory/store
 */

import { appendFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { open, rename, unlink, writeFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { ID_PATTERN, SCOPES, WHERE, cleanTags, flatten, formatNote, numberOfId, parseNote, prefixOf, scopeOfId } from './note.js'
import { foldTitle, similarNotes } from './similar.js'
import { workspaceSlug } from './workspace.js'

/** A refusal whose message is written for the model (and the panel) to read. */
export class MemoryError extends Error {}

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u
const LOG_FILE = 'activity.jsonl'
const LOG_KEEP = 400

/** How a scope is named at the start of a sentence. */
const LABEL = { session: 'Session', workspace: 'Workspace', global: 'Global' }

/** Expand `~` and resolve the home directory of the store. */
export function resolveHome(configured) {
  const fromEnv = typeof process.env.DSH_SESSION_MEMORY_HOME === 'string' ? process.env.DSH_SESSION_MEMORY_HOME.trim() : ''
  const given = typeof configured === 'string' ? configured.trim() : ''
  // A blank setting is no setting: without this, '' would resolve to the
  // process's working directory and scatter notes through the project.
  const raw = fromEnv !== '' ? fromEnv : given !== '' ? given : '~/.dsh-session-memory'
  const expanded = raw === '~' ? homedir() : raw.replace(/^~(?=[\\/])/u, () => homedir())
  return resolve(expanded)
}

/** Whether a string can name a session directory. */
export function isSessionId(id) {
  return typeof id === 'string' && SESSION_ID.test(id) && id !== '.' && id !== '..'
}

function nowIso() {
  return new Date().toISOString()
}

/**
 * Who a write came from: the role the note and the log record, and the name
 * the writer goes by — a conversation's title, or a subagent's name — when the
 * caller could tell. An unnamed agent is still an agent; it just has no name.
 * @param {{actor?: string, session?: string, name?: string}} [meta]
 */
function whoOf(meta) {
  const actor = meta?.actor === 'user' ? 'user' : 'agent'
  const name = typeof meta?.name === 'string' && meta.name.trim() !== '' ? meta.name.trim() : undefined
  return { actor, name }
}

export class MemoryStore {
  #locks = new Map()
  /** Parsed notes by path, reused while a file's size and mtime stay the same. */
  #parsed = new Map()

  /**
   * @param {string} home - absolute store directory.
   * @param {{maxTitleChars: number, maxAbstractChars: number, maxSessionNotes: number, maxWorkspaceNotes: number, maxGlobalNotes: number}} limits
   */
  constructor(home, limits) {
    this.home = home
    this.limits = limits
  }

  /**
   * The directory of a scope. A session note needs the conversation, a
   * workspace note the workspace; global needs neither.
   * @param {'session'|'workspace'|'global'} scope
   * @param {{session?: string, workspace?: string}} [origin]
   */
  dirOf(scope, origin) {
    if (scope === 'global') return join(this.home, 'global')
    if (scope === 'workspace') {
      const slug = workspaceSlug(origin?.workspace)
      if (slug === '') throw new MemoryError('Workspace memory needs a workspace; this conversation has none.')
      return join(this.home, 'workspaces', slug)
    }
    if (!isSessionId(origin?.session)) throw new MemoryError('Session memory needs a conversation; this call has no session.')
    return join(this.home, 'sessions', origin.session)
  }

  trashOf(scope, origin) {
    if (scope === 'global') return join(this.home, '.trash', 'global')
    if (scope === 'workspace') return join(this.home, '.trash', 'workspaces', workspaceSlug(origin?.workspace))
    return join(this.home, '.trash', 'sessions', origin?.session)
  }

  // ---- reading (synchronous: notes are small, and the prompt reads them inline)

  /** Every readable note of a scope, newest change first. */
  list(scope, origin) {
    let dir
    try { dir = this.dirOf(scope, origin) } catch { return [] }
    let names
    try { names = readdirSync(dir) } catch { return [] }
    const notes = []
    const prefix = prefixOf(scope)
    for (const name of names) {
      const id = name.endsWith('.md') ? name.slice(0, -3) : ''
      if (!ID_PATTERN.test(id) || !id.startsWith(prefix)) continue
      const note = this.#readFile(join(dir, name), id)
      if (note !== undefined) notes.push({ ...note, scope })
    }
    return notes.sort((a, b) => String(b.updated).localeCompare(String(a.updated)) || numberOfId(b.id) - numberOfId(a.id))
  }

  /** One note by id, or undefined. */
  get(id, origin) {
    const scope = scopeOfId(id)
    if (scope === undefined) return undefined
    let dir
    try { dir = this.dirOf(scope, origin) } catch { return undefined }
    const note = this.#readFile(join(dir, `${id}.md`), id)
    return note === undefined ? undefined : { ...note, scope }
  }

  /** One note by id, or a refusal that tells the model how to find it. */
  require(id, origin) {
    const text = String(id ?? '').trim()
    this.#dirOfId(text, origin)
    const note = this.get(text, origin)
    if (note === undefined) throw new MemoryError(`There is no note ${text}${WHERE[scopeOfId(text)] ?? ''}. read_memory lists the notes that exist.`)
    return note
  }

  /** The directory a note id lives in, or a refusal for a malformed id. */
  #dirOfId(id, origin) {
    const scope = scopeOfId(id)
    if (scope === undefined) throw new MemoryError(`"${id}" is not a note id. Ids look like s3 (session), w3 (workspace), or g12 (global); read_memory lists them.`)
    return this.dirOf(scope, origin)
  }

  // The prompt index lists every note on every model step, so a file is parsed
  // again only when its size or modification time changed.
  #readFile(path, id) {
    try {
      const stat = statSync(path)
      const hit = this.#parsed.get(path)
      if (hit !== undefined && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.note
      const note = parseNote(readFileSync(path, 'utf8'), { id, mtime: stat.mtime.toISOString() })
      this.#parsed.set(path, { mtimeMs: stat.mtimeMs, size: stat.size, note })
      return note
    } catch {
      this.#parsed.delete(path)
      return undefined
    }
  }

  /** The highest id number a scope has used, deleted notes included, so an id is never reused. */
  #highest(scope, origin) {
    let highest = 0
    const prefix = prefixOf(scope)
    for (const dir of [this.dirOf(scope, origin), this.trashOf(scope, origin)]) {
      let names
      try { names = readdirSync(dir) } catch { continue }
      for (const name of names) {
        const match = /^([swg][0-9]+)(?:[.~][^/]*)?\.md$/u.exec(name)
        if (match === null || !match[1].startsWith(prefix)) continue
        highest = Math.max(highest, numberOfId(match[1]))
      }
    }
    return highest
  }

  // ---- writing ------------------------------------------------------------

  async #locked(key, task) {
    const before = this.#locks.get(key) ?? Promise.resolve()
    let release
    const gate = new Promise(done => { release = done })
    const chain = before.then(() => gate)
    this.#locks.set(key, chain)
    try {
      await before
      return await task()
    } finally {
      release()
      if (this.#locks.get(key) === chain) this.#locks.delete(key)
    }
  }

  async #replace(path, text) {
    const temporary = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
    await writeFile(temporary, text, 'utf8')
    try {
      await rename(temporary, path)
    } catch (error) {
      await unlink(temporary).catch(() => {})
      throw error
    }
  }

  /**
   * The one place the length rules live: the title and the abstract are
   * checked here, on the way in, and never again. The body has no limit.
   */
  #checkText(title, content, abstract) {
    const { maxTitleChars, maxAbstractChars } = this.limits
    if (title !== undefined) {
      if (title.length === 0) throw new MemoryError('title is empty. Give the note a short title that says what it is about.')
      if (title.includes('\n')) throw new MemoryError('title must be one line.')
      if (title.length > maxTitleChars) throw new MemoryError(`title has ${title.length} characters; the limit is ${maxTitleChars}. Shorten it and put the detail in abstract or content.`)
    }
    if (abstract !== undefined) {
      if (abstract.length > maxAbstractChars) throw new MemoryError(`abstract has ${abstract.length} characters; the limit is ${maxAbstractChars}. Put the detail in content; the abstract is one paragraph the prompt can show in full.`)
    }
    if (content !== undefined) {
      // The body has no length limit: it is saved whole, and only shown in part
      // (readChars per read_memory call).
      if (content.trim().length === 0) throw new MemoryError('content is empty.')
    }
  }

  #capacity(scope) {
    if (scope === 'global') return this.limits.maxGlobalNotes
    if (scope === 'workspace') return this.limits.maxWorkspaceNotes
    return this.limits.maxSessionNotes
  }

  /**
   * Log a change to `note`: what happened, and who did it — the writing
   * session and the name it goes by, so the card can say which agent rather
   * than "an agent". A person at the card logs only the role: the session the
   * log lives in belongs to the conversation, not to them.
   */
  #record(origin, op, note, meta, extra) {
    const { actor, name } = whoOf(meta)
    const authorSession = actor === 'agent' && isSessionId(meta?.session) ? meta.session : undefined
    this.log(origin?.session, {
      op, id: note.id, scope: note.scope, title: note.title, ...extra, actor,
      ...(authorSession === undefined ? {} : { authorSession }),
      ...(actor === 'agent' && name !== undefined ? { author: name } : {}),
    })
  }

  /**
   * Create a note.
   * @returns {Promise<{note: object, similar: object[]}>}
   */
  async create(scope, origin, input, meta) {
    const result = await this.#create(scope, origin, input, meta)
    this.#record(origin, 'write', result.note, meta)
    return result
  }

  async #create(scope, origin, input, meta) {
    const title = String(input.title ?? '').trim()
    const content = String(input.content ?? '').trim()
    const abstract = flatten(input.abstract)
    this.#checkText(title, content, abstract === '' ? undefined : abstract)
    const dir = this.dirOf(scope, origin)
    return this.#locked(dir, async () => {
      const existing = this.list(scope, origin)
      const sameTitle = existing.find(note => foldTitle(note.title) === foldTitle(title))
      if (sameTitle !== undefined) {
        throw new MemoryError(`Note ${sameTitle.id} already has this title. Update it with edit_memory, or give the new note a title that says how it differs.`)
      }
      if (existing.length >= this.#capacity(scope)) {
        const oldest = existing.slice(-5).map(note => `${note.id} "${note.title}"`).join(', ')
        throw new MemoryError(`${LABEL[scope]} memory is full (${existing.length} notes). Merge or delete notes first; the least recently changed are ${oldest}.`)
      }
      // Every scope this conversation can read is a place a restatement may hide.
      const others = SCOPES.filter(name => name !== scope).flatMap(name => this.list(name, origin))
      const pool = [...existing, ...others].filter(note => note.id !== input.exclude)
      // A note with the same title in another scope is the strongest look-alike there is.
      const twins = pool.filter(note => foldTitle(note.title) === foldTitle(title)).map(note => ({ note, score: 1 }))
      const similar = [...twins, ...similarNotes({ title, abstract, content }, pool, 0.5).filter(({ note }) => !twins.some(twin => twin.note === note))]
        .slice(0, 3)
        .map(({ note, score }) => ({ id: note.id, scope: note.scope, title: note.title, likeness: Math.round(score * 100) / 100 }))
      await mkdir(dir, { recursive: true })
      const at = nowIso()
      const who = whoOf(meta)
      let number = this.#highest(scope, origin)
      for (let attempt = 0; attempt < 50; attempt += 1) {
        number += 1
        const id = `${prefixOf(scope)}${number}`
        const note = {
          id,
          title,
          ...(abstract === '' ? {} : { abstract }),
          tags: cleanTags(input.tags),
          created: at,
          updated: at,
          createdBy: who.actor,
          ...(who.name === undefined ? {} : { createdByName: who.name }),
          updatedBy: who.actor,
          ...(who.name === undefined ? {} : { updatedByName: who.name }),
          ...(isSessionId(meta?.session) ? { session: meta.session } : {}),
          ...(scope === 'workspace' ? { workspace: origin.workspace } : {}),
          content,
        }
        let handle
        try {
          handle = await open(join(dir, `${id}.md`), 'wx')
        } catch (error) {
          if (error?.code === 'EEXIST') continue
          throw error
        }
        try {
          await handle.writeFile(formatNote(note), 'utf8')
        } finally {
          await handle.close()
        }
        return { note: { ...note, scope }, similar }
      }
      throw new MemoryError('Could not allocate a note id; try again.')
    })
  }

  /**
   * Change a note's title, abstract, content, or tags. Rewriting only the
   * abstract is a change of description, not of memory, so it leaves
   * `updated` alone: the note keeps its place in the lists.
   * @returns {Promise<{note: object, changed: string[]}>}
   */
  async update(id, origin, patch, meta) {
    const dir = this.#dirOfId(String(id ?? '').trim(), origin)
    return this.#locked(dir, async () => {
      const before = this.require(id, origin)
      const next = { ...before }
      const changed = []
      if (patch.title !== undefined) {
        const title = String(patch.title).trim()
        this.#checkText(title, undefined)
        if (title !== before.title) {
          const clash = this.list(before.scope, origin).find(note => note.id !== before.id && foldTitle(note.title) === foldTitle(title))
          if (clash !== undefined) throw new MemoryError(`Note ${clash.id} already has that title. Merge the two notes instead: edit one, delete the other.`)
          next.title = title
          changed.push('title')
        }
      }
      if (patch.content !== undefined || patch.append !== undefined) {
        let content = patch.content !== undefined ? String(patch.content).trim() : before.content
        if (patch.append !== undefined && String(patch.append).trim() !== '') content = `${content}\n\n${String(patch.append).trim()}`
        this.#checkText(undefined, content)
        if (content !== before.content) {
          next.content = content
          changed.push('content')
        }
      }
      if (patch.abstract !== undefined) {
        const abstract = flatten(patch.abstract)
        if (abstract !== '') this.#checkText(undefined, undefined, abstract)
        if (abstract !== (before.abstract ?? '')) {
          if (abstract === '') delete next.abstract
          else next.abstract = abstract
          changed.push('abstract')
        }
      }
      if (patch.tags !== undefined) {
        const tags = cleanTags(patch.tags)
        if (tags.join('\u0000') !== (before.tags ?? []).join('\u0000')) {
          next.tags = tags
          changed.push('tags')
        }
      }
      if (changed.length === 0) return { note: before, changed }
      // The abstract describes the note; changing only it is not a change of
      // memory, so the note keeps its `updated` time and its place in the list.
      if (changed.length > 1 || changed[0] !== 'abstract') {
        const who = whoOf(meta)
        next.updated = nowIso()
        next.updatedBy = who.actor
        // The name goes with the role: an agent that once edited this note
        // must not keep its name on a change a person made, or the reverse.
        if (who.name === undefined) delete next.updatedByName
        else next.updatedByName = who.name
      }
      if (isSessionId(meta?.session) && before.scope === 'session') next.session = meta.session
      await this.#replace(join(dir, `${before.id}.md`), formatNote(next))
      const note = { ...next, scope: before.scope }
      this.#record(origin, 'edit', note, meta, { fields: changed })
      return { note, changed }
    })
  }

  /**
   * Change a note, then move it to `scope` when that differs: what the
   * edit_memory tool and the card's Save both do. A move refused after a
   * change was saved comes back as `notMoved` instead of being thrown, so the
   * caller can say that the change stands.
   * @returns {Promise<{note: object, changed: string[], from?: object, notMoved?: MemoryError}>}
   */
  async edit(id, origin, patch, scope, meta) {
    const { note, changed } = await this.update(id, origin, patch, meta)
    if (scope === undefined || scope === note.scope) return { note, changed }
    try {
      return { ...await this.move(note.id, origin, scope, meta), changed }
    } catch (error) {
      if (!(error instanceof MemoryError) || changed.length === 0) throw error
      return { note, changed, notMoved: error }
    }
  }

  /**
   * Move a note to another scope. It gets an id there; the old id is retired.
   * @returns {Promise<{note: object, from: object}>}
   */
  async move(id, origin, scope, meta) {
    const from = this.require(id, origin)
    if (from.scope === scope) throw new MemoryError(`${from.id} is already a ${scope} note.`)
    const twin = this.list(scope, origin).find(note => foldTitle(note.title) === foldTitle(from.title))
    if (twin !== undefined) throw new MemoryError(`${LABEL[scope]} note ${twin.id} already has this title. Merge ${from.id} into it with edit_memory and delete ${from.id}.`)
    const { note } = await this.#create(scope, origin, { title: from.title, abstract: from.abstract, content: from.content, tags: from.tags, exclude: from.id }, meta)
    await this.#remove(from.id, origin)
    this.#record(origin, 'move', note, meta, { from: from.id })
    return { note, from }
  }

  /**
   * Delete a note: its file moves to the trash folder, where a person can
   * still recover it.
   */
  async remove(id, origin, meta) {
    const note = await this.#remove(id, origin)
    this.#record(origin, 'delete', note, meta)
    return note
  }

  async #remove(id, origin) {
    const dir = this.#dirOfId(String(id ?? '').trim(), origin)
    return this.#locked(dir, async () => {
      const note = this.require(id, origin)
      const trash = this.trashOf(note.scope, origin)
      await mkdir(trash, { recursive: true })
      const stamp = nowIso().replace(/[:.]/gu, '-')
      const path = join(dir, `${note.id}.md`)
      await rename(path, join(trash, `${note.id}~${stamp}.md`))
      this.#parsed.delete(path)
      return note
    })
  }

  // ---- the activity log of a session ----------------------------------------

  /** Record one memory operation made in (or for) a session. Never throws. */
  log(session, entry) {
    if (!isSessionId(session)) return
    try {
      const dir = this.dirOf('session', { session })
      mkdirSync(dir, { recursive: true })
      const path = join(dir, LOG_FILE)
      appendFileSync(path, `${JSON.stringify({ at: nowIso(), ...entry })}\n`, 'utf8')
      if (Math.random() < 0.05) this.#trimLog(path)
    } catch {
      // The log is a convenience for the panel; memory itself is already saved.
    }
  }

  #trimLog(path) {
    const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean)
    if (lines.length > LOG_KEEP * 2) writeFileSync(path, `${lines.slice(-LOG_KEEP).join('\n')}\n`, 'utf8')
  }

  /** The newest log entries of a session, newest first. */
  activity(session, limit = 120) {
    if (!isSessionId(session)) return []
    let text
    try { text = readFileSync(join(this.dirOf('session', { session }), LOG_FILE), 'utf8') } catch { return [] }
    const out = []
    const lines = text.split('\n')
    for (let index = lines.length - 1; index >= 0 && out.length < limit; index -= 1) {
      if (lines[index].trim() === '') continue
      try { out.push(JSON.parse(lines[index])) } catch { /* a torn line */ }
    }
    return out
  }
}
