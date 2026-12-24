/**
 * dsh-session-memory — memory notes for DeepSeek Harness agents, in three
 * scopes: session notes that belong to one conversation, workspace notes that
 * belong to every session opened in one folder, and global notes that every
 * session sees.
 *
 * - Four tools: write_memory, edit_memory, read_memory, delete_memory.
 * - A bundled skill (`skills/session-memory/SKILL.md`) says what is worth
 *   remembering, which scope to use, and how to keep memory tidy.
 * - A prompt context lists the notes this session can see (id, title, tags,
 *   and the abstract in full — one line each), so the agent knows its memory
 *   without a tool call.
 * - Routes for the Memory side card (client.js).
 *
 * Notes are Markdown files under ~/.dsh-session-memory (see lib/store.js).
 * A subagent shares the memory of the conversation that started it, and every
 * session in the same workspace shares the workspace's notes.
 *
 * @module dsh-session-memory
 */

import { MemoryStore, resolveHome } from './lib/store.js'
import { createTools } from './lib/tools.js'
import { renderIndex } from './lib/context.js'
import { panelRoutes } from './lib/panel.js'
import { registerRoutes } from './lib/routes.js'
import { workspacePathOf } from './lib/workspace.js'

export const name = 'dsh-session-memory'
export const inject = ['tools', 'systemPrompt']

/** Defaults for every tunable value; the profile patch row may override each. */
export const DEFAULTS = Object.freeze({
  home: '~/.dsh-session-memory',
  // A note is three parts, and only the first two are limited: the title is a
  // label for the side card, the abstract is the note as one paragraph. Both
  // are checked when a note is written or edited, never again afterwards.
  maxTitleChars: 120,
  maxAbstractChars: 200,
  // A note's body is saved whole, however long. read_memory returns at most
  // this many characters of it per call (0: no limit) and says how to read on.
  readChars: 4000,
  // How many notes a scope holds before it refuses a new one. The narrowest
  // scope is the one read most often, so it stays the smallest: a full session
  // list forces a merge, not a longer index.
  maxSessionNotes: 20,
  maxWorkspaceNotes: 30,
  maxGlobalNotes: 40,
  // The memory index in the prompt: total characters (0 turns it off), and —
  // for a note written before abstracts existed — how much of its body stands
  // in for one.
  promptChars: 3000,
  previewChars: 120,
  // Record reads and searches in the session's activity log, too.
  logReads: true,
})

/** Merge the row config onto the defaults, keeping only known, well-typed keys. */
export function readConfig(raw) {
  const config = { ...DEFAULTS }
  if (raw !== null && typeof raw === 'object') {
    for (const [key, value] of Object.entries(DEFAULTS)) {
      const given = raw[key]
      if (typeof value === 'number' ? (typeof given === 'number' && Number.isFinite(given) && given >= 0) : typeof given === typeof value) {
        config[key] = given
      }
    }
  }
  return Object.freeze(config)
}

/** Context order: after DSH's own runtime facts (working directory 100 … web surface 210). */
const CONTEXT_ORDER = 300

/**
 * Which session's memory an Agent uses. An ordinary session owns its memory;
 * a subagent uses the memory of the conversation that started it, found by
 * walking the parent links seen so far in this process.
 */
export class Owners {
  #parents = new Map()

  ofAgent(agent) {
    const session = agent?.session
    const header = session?.header ?? {}
    const id = String(session?.id ?? header.id ?? agent?.id ?? '')
    if (id === '') return { owner: undefined, session: undefined }
    if (header.origin === 'subagent' && typeof header.parentSession === 'string' && header.parentSession !== id) {
      this.#parents.set(id, header.parentSession)
    }
    return { owner: this.ofId(id), session: id }
  }

  ofId(id) {
    let owner = id
    for (let hop = 0; hop < 16 && this.#parents.has(owner); hop += 1) owner = this.#parents.get(owner)
    return owner
  }
}

export function apply(ctx, rawConfig) {
  const config = readConfig(rawConfig)
  const store = new MemoryStore(resolveHome(config.home), config)
  const owners = new Owners()

  /**
   * The conversation whose memory a call belongs to (a subagent's is its
   * parent's), the workspace it runs in, and the agent's own session.
   */
  const originOf = agent => {
    const { owner, session } = owners.ofAgent(agent)
    return { session: owner, agentSession: session, workspace: workspacePathOf(ctx, owner, agent) }
  }

  /**
   * The name a writing agent goes by, so memory says which agent changed a
   * note and not just "an agent": a conversation's title, or a subagent's path
   * name inside its creator's tree. Both services are optional — a profile
   * without them still writes memory, and the change is recorded under the
   * plain role.
   */
  let titles
  let subagents
  const nameOf = agent => {
    const { owner, session } = owners.ofAgent(agent)
    if (session !== undefined && session !== owner) {
      // A subagent has no title of its own; its name is what the tree calls it.
      try {
        const names = subagents?.namesOf?.(agent)
        if (typeof names?.self === 'string' && names.self !== '') return names.self
      } catch { /* a member that is no longer live has no name */ }
      return undefined
    }
    try {
      const snapshot = titles?.get?.(agent?.session)
      if (typeof snapshot?.title === 'string' && snapshot.title.trim() !== '') return snapshot.title.trim()
    } catch { /* no title yet, or no session to read one from */ }
    return undefined
  }

  /** Who is writing: the agent's own session, and its name. */
  const identityOf = exec => {
    const origin = originOf(exec?.agent)
    return { session: origin.agentSession ?? origin.session, name: nameOf(exec?.agent) }
  }

  ctx.inject(['sessionTitle'], scoped => {
    titles = scoped.sessionTitle
    scoped.effect(() => () => { titles = undefined })
  })
  ctx.inject(['subagents'], scoped => {
    subagents = scoped.subagents
    scoped.effect(() => () => { subagents = undefined })
  })

  for (const definition of createTools({ store, originOf: exec => originOf(exec?.agent), identityOf, config })) {
    ctx.effect(() => ctx.tools.register(definition), `session-memory: ${definition.name}`)
  }

  ctx.effect(() => ctx.systemPrompt.context({
    name: 'session-memory:index',
    order: CONTEXT_ORDER,
    interpolate: false,
    text: context => {
      if (context?.agent === undefined) return ''
      try {
        const origin = originOf(context.agent)
        return renderIndex({
          session: store.list('session', origin),
          workspace: store.list('workspace', origin),
          global: store.list('global'),
        }, config)
      } catch (error) {
        ctx.logger?.warn?.(`session-memory: index unavailable: ${error instanceof Error ? error.message : error}`)
        return ''
      }
    },
  }), 'session-memory: prompt index')

  registerRoutes(ctx, panelRoutes({
    store,
    config,
    originOfId: id => {
      const owner = owners.ofId(id)
      return { session: owner, workspace: workspacePathOf(ctx, owner) }
    },
  }))
}
