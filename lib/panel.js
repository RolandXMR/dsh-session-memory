/**
 * What the Memory side card reads and changes. A person's edits go through
 * the same store as the agent's tools, and are logged with actor "user", so
 * the card and the agent always agree on what memory holds.
 *
 * @module dsh-session-memory/panel
 */

import { readdirSync, statSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { MemoryError, isSessionId } from './store.js'

/** A cheap fingerprint of everything the card shows: file names, sizes, and times. */
function fingerprint(dirs) {
  const hash = createHash('sha1')
  for (const dir of dirs) {
    let names
    try { names = readdirSync(dir).sort() } catch { hash.update(`${dir}:none;`); continue }
    for (const name of names) {
      try {
        const stat = statSync(join(dir, name))
        hash.update(`${name}:${stat.size}:${stat.mtimeMs};`)
      } catch { /* vanished while listing */ }
    }
  }
  return hash.digest('hex').slice(0, 16)
}

/**
 * @param {{store: import('./store.js').MemoryStore, config: any, ownerOfId: (id: string) => string|undefined}} deps
 */
export function panelRoutes({ store, config, ownerOfId }) {
  function ownerFrom(body) {
    const id = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
    if (!isSessionId(id)) throw new MemoryError('Open a conversation to see its memory.')
    return { owner: ownerOfId(id), session: id }
  }

  return {
    state(body) {
      const { owner } = ownerFrom(body)
      const dirs = [store.dirOf('session', owner), store.dirOf('global')]
      const version = fingerprint(dirs)
      if (typeof body.since === 'string' && body.since === version) return { unchanged: true, version }
      return {
        version,
        paths: { session: dirs[0], global: dirs[1], trash: join(store.home, '.trash') },
        limits: {
          maxSessionNotes: config.maxSessionNotes,
          maxGlobalNotes: config.maxGlobalNotes,
          maxTitleChars: config.maxTitleChars,
          maxContentChars: config.maxContentChars,
        },
        session: store.list('session', owner),
        global: store.list('global'),
        activity: store.activity(owner, 150),
      }
    },

    async save(body) {
      const { owner, session } = ownerFrom(body)
      const meta = { actor: 'user', session }
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      const scope = body.scope === 'global' ? 'global' : 'session'
      if (id === '') {
        const { note } = await store.create(scope, owner, { title: body.title, content: body.content, tags: body.tags }, meta)
        store.log(owner, { op: 'write', id: note.id, scope, title: note.title, actor: 'user' })
        return { id: note.id }
      }
      const result = await store.update(id, owner, { title: body.title, content: body.content, tags: body.tags }, meta)
      let note = result.note
      if (result.changed.length > 0) store.log(owner, { op: 'edit', id: note.id, scope: note.scope, title: note.title, fields: result.changed, actor: 'user' })
      if (scope !== note.scope) {
        const moved = await store.move(note.id, owner, scope, meta)
        store.log(owner, { op: 'move', id: moved.note.id, from: moved.from.id, scope, title: moved.note.title, actor: 'user' })
        note = moved.note
      }
      return { id: note.id }
    },

    async move(body) {
      const { owner, session } = ownerFrom(body)
      const scope = body.scope === 'global' ? 'global' : 'session'
      const moved = await store.move(String(body.id ?? ''), owner, scope, { actor: 'user', session })
      store.log(owner, { op: 'move', id: moved.note.id, from: moved.from.id, scope, title: moved.note.title, actor: 'user' })
      return { id: moved.note.id }
    },

    async delete(body) {
      const { owner } = ownerFrom(body)
      const note = await store.remove(String(body.id ?? ''), owner)
      store.log(owner, { op: 'delete', id: note.id, scope: note.scope, title: note.title, actor: 'user' })
      return { id: note.id }
    },

    /** Show a memory folder (session, global, or trash) in the system file manager. */
    async reveal(body) {
      const { owner } = ownerFrom(body)
      const dir = body.which === 'trash' ? join(store.home, '.trash') : store.dirOf(body.which === 'global' ? 'global' : 'session', owner)
      // Make sure there is a folder to show even before the first note.
      await mkdir(dir, { recursive: true })
      const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
      const child = spawn(command, [dir], { detached: true, stdio: 'ignore' })
      child.on('error', () => {})
      child.unref()
      return { path: dir }
    },
  }
}
