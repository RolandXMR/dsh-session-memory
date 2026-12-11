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
import { SCOPES } from './note.js'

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
 * @param {{store: import('./store.js').MemoryStore, config: any, originOfId: (id: string) => {session?: string, workspace?: string}}} deps
 */
export function panelRoutes({ store, config, originOfId }) {
  function originFrom(body) {
    const id = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
    if (!isSessionId(id)) throw new MemoryError('Open a conversation to see its memory.')
    return originOfId(id)
  }

  /** A scope's folder, or undefined for a workspace scope with no workspace. */
  const dirOrNone = (scope, origin) => {
    try { return store.dirOf(scope, origin) } catch { return undefined }
  }

  const scopeOrSession = value => (SCOPES.includes(value) ? value : 'session')

  return {
    state(body) {
      const origin = originFrom(body)
      const dirs = SCOPES.map(scope => dirOrNone(scope, origin)).filter(dir => dir !== undefined)
      const version = fingerprint(dirs)
      if (typeof body.since === 'string' && body.since === version) return { unchanged: true, version }
      return {
        version,
        paths: {
          session: dirOrNone('session', origin),
          workspace: dirOrNone('workspace', origin) ?? null,
          global: dirOrNone('global', origin),
          trash: join(store.home, '.trash'),
        },
        // The folder the sessions of this workspace share, as a person knows it.
        workspacePath: origin.workspace ?? null,
        limits: {
          maxSessionNotes: config.maxSessionNotes,
          maxWorkspaceNotes: config.maxWorkspaceNotes,
          maxGlobalNotes: config.maxGlobalNotes,
          maxTitleChars: config.maxTitleChars,
          maxAbstractChars: config.maxAbstractChars,
        },
        session: store.list('session', origin),
        workspace: store.list('workspace', origin),
        global: store.list('global'),
        activity: store.activity(origin.session, 150),
      }
    },

    async save(body) {
      const origin = originFrom(body)
      const meta = { actor: 'user', session: origin.session }
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      const scope = scopeOrSession(body.scope)
      const input = { title: body.title, abstract: body.abstract, content: body.content, tags: body.tags }
      if (id === '') return { id: (await store.create(scope, origin, input, meta)).note.id }
      const { note, notMoved } = await store.edit(id, origin, input, scope, meta)
      if (notMoved !== undefined) throw new MemoryError(`Saved, but not moved: ${notMoved.message}`)
      return { id: note.id }
    },

    async move(body) {
      const origin = originFrom(body)
      const { note } = await store.move(String(body.id ?? ''), origin, scopeOrSession(body.scope), { actor: 'user', session: origin.session })
      return { id: note.id }
    },

    async delete(body) {
      const origin = originFrom(body)
      return { id: (await store.remove(String(body.id ?? ''), origin, { actor: 'user', session: origin.session })).id }
    },

    /** Show a memory folder (session, workspace, global, or trash) in the system file manager. */
    async reveal(body) {
      const origin = originFrom(body)
      const which = ['workspace', 'global', 'trash'].includes(body.which) ? body.which : 'session'
      const dir = which === 'trash' ? join(store.home, '.trash') : dirOrNone(which, origin)
      if (dir === undefined) throw new MemoryError('This conversation has no workspace, so there is no workspace folder to show.')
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
