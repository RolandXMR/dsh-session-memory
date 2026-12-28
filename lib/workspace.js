/**
 * Which workspace a conversation belongs to, and the folder its notes live in.
 *
 * A workspace is the folder a person opened a session in. Its notes belong to
 * every session opened there — not to one conversation, and not to every
 * session everywhere — so the answer to "does this apply here?" is a folder,
 * not a chat.
 *
 * DSH's workspace registry owns the session → workspace mapping: a workspace
 * lists the sessions it accounts for, and knows the folder they share. Since
 * DSH 0.4 that folder is the main directory of the workspace's default
 * environment (`workspaceRegistry.environments.mainDirectory(
 * workspace.defaultEnvironmentId)`); before, the record carried `workspace.path`
 * itself. A session the registry does not list (one that predates it, or a
 * subagent, which is mapped to the conversation that started it first) falls
 * back to the working directory its header records.
 *
 * The folder on disk is named after the workspace path, so a person can find
 * it with no lookup table: `/Users/me/Desktop/proj` becomes
 * `Users-me-Desktop-proj` under the store's `workspaces/` directory. Two paths
 * that differ only by a separator versus a dash would share a name; the note
 * files record their own workspace path, and the card shows it, so a collision
 * is visible rather than silent.
 *
 * @module dsh-session-memory/workspace
 */

import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

/** Characters a folder name may not keep: anything but letters, digits, dot, dash, underscore. */
const UNSAFE = /[^A-Za-z0-9._-]+/gu

/** Folder names stay well under the 255-byte limit of every file system. */
const MAX_SLUG = 100

/**
 * The folder a workspace accounts its sessions in, or undefined when the
 * registry cannot say. DSH 0.4 keeps it as the main directory of the
 * workspace's default environment; earlier releases stored `workspace.path`.
 * An environment the registry no longer holds makes mainDirectory throw,
 * which answers undefined so the caller can still fall back to the session
 * header.
 */
export function workspaceDirectoryOf(registry, workspace) {
  try {
    const environments = registry?.environments
    if (workspace?.defaultEnvironmentId !== undefined && typeof environments?.mainDirectory === 'function') {
      const directory = normalise(environments.mainDirectory(workspace.defaultEnvironmentId))
      if (directory !== undefined) return directory
    }
  } catch {
    // A workspace whose environment is gone, or a host mid-upgrade: the header is the answer.
  }
  return normalise(workspace?.path)
}

/** The absolute path a workspace the agent runs in has, or undefined. */
export function workspacePathOf(ctx, sessionId, agent) {
  const id = String(sessionId ?? '')
  if (id !== '') {
    try {
      const registry = ctx?.get?.('workspaceRegistry')
      for (const workspace of registry?.list?.() ?? []) {
        const listed = workspace?.sessionIds ?? []
        if (!listed.some(entry => String(entry) === id)) continue
        const directory = workspaceDirectoryOf(registry, workspace)
        if (directory !== undefined) return directory
      }
    } catch {
      // A host without a workspace registry: the session header is the answer.
    }
  }
  // The card has only the session id, so it reads the header of the live
  // session the same way an agent's own call does.
  let header = agent?.session?.header
  if (header === undefined && id !== '') {
    try { header = ctx?.get?.('sessions')?.get?.(id)?.header } catch { /* no session service */ }
  }
  return normalise(header?.cwd)
}

/** An absolute, slash-only path without a trailing separator, or undefined. */
export function normalise(path) {
  const text = String(path ?? '').trim()
  if (text === '') return undefined
  try {
    return resolve(text)
  } catch {
    return undefined
  }
}

/**
 * The folder name of a workspace path: separators become dashes, characters a
 * file system dislikes become underscores, and a very long path keeps its head
 * plus a short digest of the whole.
 */
export function workspaceSlug(path) {
  const text = normalise(path)
  if (text === undefined) return ''
  const flat = text
    .replace(/[\\/]+/gu, '-')
    .replace(UNSAFE, '_')
    .replace(/^[-.]+/u, '')
  const name = flat === '' || flat === '.' || flat === '..' ? 'workspace' : flat
  if (name.length <= MAX_SLUG) return name
  return `${name.slice(0, MAX_SLUG - 9)}-${createHash('sha1').update(text).digest('hex').slice(0, 8)}`
}
