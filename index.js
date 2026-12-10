/**
 * dsh-session-memory — memory notes for DeepSeek Harness agents, in two
 * scopes: session notes that belong to one conversation, and global notes
 * that every session sees.
 *
 * - Four tools: write_memory, edit_memory, read_memory, delete_memory.
 * - A bundled skill (`skills/session-memory/SKILL.md`) says what is worth
 *   remembering, which scope to use, and how to keep memory tidy.
 * - A prompt context lists the notes this session can see (id, title, and
 *   the start of each), so the agent knows its memory without a tool call.
 * - Routes for the Memory side card (client.js).
 *
 * Notes are Markdown files under ~/.dsh-session-memory (see lib/store.js).
 * A subagent shares the memory of the conversation that started it.
 *
 * @module dsh-session-memory
 */

import { MemoryStore, resolveHome } from './lib/store.js'
import { createTools } from './lib/tools.js'
import { renderIndex } from './lib/context.js'
import { panelRoutes } from './lib/panel.js'
import { registerRoutes } from './lib/routes.js'

export const name = 'dsh-session-memory'
export const inject = ['tools', 'systemPrompt']

/** Defaults for every tunable value; the profile patch row may override each. */
export const DEFAULTS = Object.freeze({
  home: '~/.dsh-session-memory',
  maxTitleChars: 120,
  // A note's body is saved whole, however long. read_memory returns at most
  // this many characters of it per call (0: no limit) and says how to read on.
  readChars: 4000,
  maxSessionNotes: 50,
  maxGlobalNotes: 100,
  // The memory index in the prompt: total characters (0 turns it off) and
  // characters of each note's body shown after its title.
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

  const ownerOf = exec => owners.ofAgent(exec?.agent)
  for (const definition of createTools({ store, ownerOf, config })) {
    ctx.effect(() => ctx.tools.register(definition), `session-memory: ${definition.name}`)
  }

  ctx.effect(() => ctx.systemPrompt.context({
    name: 'session-memory:index',
    order: CONTEXT_ORDER,
    interpolate: false,
    text: context => {
      if (context?.agent === undefined) return ''
      try {
        const { owner } = owners.ofAgent(context.agent)
        return renderIndex(store.list('session', owner), store.list('global'), config)
      } catch (error) {
        ctx.logger?.warn?.(`session-memory: index unavailable: ${error instanceof Error ? error.message : error}`)
        return ''
      }
    },
  }), 'session-memory: prompt index')

  registerRoutes(ctx, panelRoutes({ store, config, ownerOfId: id => owners.ofId(id) }))
}
