// Smoke test: the store, the tools, the prompt index, and the panel routes,
// against a temporary home directory. Run with `node test/smoke.mjs`.
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'dsm-'))
process.env.DSH_SESSION_MEMORY_HOME = home

const { MemoryStore, MemoryError, resolveHome } = await import('../lib/store.js')
const { parseNote, formatNote, cleanTags } = await import('../lib/note.js')
const { renderIndex } = await import('../lib/context.js')
const { similarNotes, searchNotes } = await import('../lib/similar.js')
const { createTools, idList, noteText } = await import('../lib/tools.js')
const { panelRoutes } = await import('../lib/panel.js')
const plugin = await import('../index.js')

const config = plugin.readConfig({ maxSessionNotes: 4, promptChars: 900 })
assert.equal(config.maxSessionNotes, 4)
assert.equal(config.maxGlobalNotes, 100)
assert.equal(plugin.readConfig({ maxSessionNotes: -1, home: 3 }).maxSessionNotes, 50)
assert.equal(resolveHome('~/.x'), home, 'the env variable wins')

const store = new MemoryStore(home, config)
const A = 'session-aaaa-1111'
const B = 'session-bbbb-2222'
const agentMeta = { actor: 'agent', session: A }

// ---- note format round trip, and hand-written files
const note = { id: 's1', title: 'Use "pnpm": never npm', tags: ['tooling', 'repo'], created: 'c', updated: 'u', createdBy: 'agent', updatedBy: 'agent', session: A, content: 'Line one\n\n- two' }
assert.deepEqual(parseNote(formatNote(note), { id: 's1', mtime: 'm' }), note)
const hand = parseNote('---\ntitle: Bare title here\ntags: a, b\n---\nbody', { id: 'g9', mtime: 'm' })
assert.equal(hand.title, 'Bare title here')
assert.deepEqual(hand.tags, ['a', 'b'])
assert.equal(hand.createdBy, 'user')
assert.equal(parseNote('# Heading only\ntext', { id: 'g2', mtime: 'm' }).title, 'Heading only')
assert.deepEqual(cleanTags(' ops, AWS ,aws,, '), ['ops', 'AWS'], 'a comma string is tags too')

// ---- create, duplicates, likeness, capacity
const s1 = await store.create('session', A, { title: 'Build with pnpm', content: 'The repo uses pnpm workspaces; npm install breaks the lockfile.', tags: ['tooling'] }, agentMeta)
assert.equal(s1.note.id, 's1')
assert.deepEqual(s1.similar, [])
await assert.rejects(store.create('session', A, { title: 'build with PNPM.', content: 'x' }, agentMeta), /already has this title/)
const s2 = await store.create('session', A, { title: 'Lockfile rule', content: 'The repo uses pnpm workspaces; npm install breaks the lockfile badly.' }, agentMeta)
assert.equal(s2.note.id, 's2')
assert.equal(s2.similar[0]?.id, 's1', 'a restatement is reported')
await assert.rejects(store.create('session', A, { title: 'x'.repeat(121), content: 'y' }, agentMeta), MemoryError)
const long = 'word '.repeat(3000).trim()
const big = await store.create('session', 'session-cccc-3333', { title: 'A long note', content: long }, agentMeta)
assert.equal(store.get(big.note.id, 'session-cccc-3333').content, long, 'a long body is saved whole')
await assert.rejects(store.create('session', A, { title: 'two\nlines', content: 'y' }, agentMeta), /one line/)
await assert.rejects(store.create('session', undefined, { title: 't', content: 'y' }, agentMeta), /needs a conversation/)
await store.create('session', A, { title: 'Third', content: 'c3' }, agentMeta)
await store.create('session', A, { title: 'Fourth', content: 'c4' }, agentMeta)
await assert.rejects(store.create('session', A, { title: 'Fifth', content: 'c5' }, agentMeta), /memory is full/)

// ---- CJK likeness and search
const cjk = similarNotes({ title: '用户偏好中文回答', content: '回答问题时使用中文' }, [{ id: 'g1', title: '用户偏好', content: '用户希望用中文回答问题' }], 0.2)
assert.equal(cjk.length, 1)
assert.equal(searchNotes('lockfile', [s1.note, s2.note]).length, 2)
assert.equal(searchNotes('pnpm lockfile', [s1.note, { id: 's9', title: 'Other', content: 'pnpm only' }]).length, 1)

// ---- update, append, no-op
const edited = await store.update('s1', A, { append: 'Run pnpm -w build.', tags: ['tooling', 'build'] }, { actor: 'user', session: A })
assert.deepEqual(edited.changed, ['content', 'tags'])
assert.match(store.get('s1', A).content, /Run pnpm -w build\.$/)
assert.equal(store.get('s1', A).updatedBy, 'user')
assert.deepEqual((await store.update('s1', A, { title: 'Build with pnpm' }, agentMeta)).changed, [])
await assert.rejects(store.update('s1', A, { title: 'Third' }, agentMeta), /already has that title/)
await assert.rejects(store.update('s7', A, { title: 'z' }, agentMeta), /no note s7/)
await assert.rejects(store.update('x7', A, { title: 'z' }, agentMeta), /not a note id/)

// ---- move and delete; ids are never reused
const moved = await store.move('s1', A, 'global', agentMeta)
assert.equal(moved.note.id, 'g1')
assert.equal(store.get('s1', A), undefined)
assert.equal(store.get('g1', B).title, 'Build with pnpm', 'global notes are seen by every session')
assert.equal((await store.remove('s4', A)).id, 's4')
const s5 = await store.create('session', A, { title: 'After delete', content: 'c' }, agentMeta)
assert.equal(s5.note.id, 's5', 'a deleted id is not handed out again')
assert.equal(readdirSync(join(home, '.trash', 'sessions', A)).length, 2)
assert.equal(store.list('session', B).length, 0, 'sessions do not see each other')

// ---- the prompt index: budget, order, overflow
for (let index = 0; index < 30; index += 1) {
  await store.create('global', B, { title: `Global fact number ${index}`, content: `Some body text for fact ${index} `.repeat(6) }, { actor: 'agent', session: B })
}
const text = renderIndex(store.list('session', A), store.list('global'), config)
assert.ok(text.length <= config.promptChars, `index stays within its budget (${text.length})`)
assert.ok(renderIndex(store.list('session', A), store.list('global'), { ...config, promptChars: 3000 }).length <= 3000)
assert.ok(text.indexOf('Session notes') < text.indexOf('Global notes'))
assert.match(text, /- s5 After delete — c/)
assert.match(text, /older global notes not listed/)
assert.equal(renderIndex([], [], config), '')
assert.equal(renderIndex(store.list('session', A), [], { ...config, promptChars: 0 }), '')

// ---- the tools, through a fake exec
const tools = Object.fromEntries(createTools({ store, config, ownerOf: exec => ({ owner: exec.owner, session: exec.owner }) }).map(tool => [tool.name, tool]))
const run = (name, args, owner = B) => tools[name].execute(args, { owner })
const written = await run('write_memory', { scope: 'session', title: 'Deploy target', content: 'Staging is eu-west-1.', tags: 'ops, aws' })
assert.equal(written.id, 's1')
assert.match((await run('write_memory', { scope: 'session', title: 'Deploy target', content: 'again' })).text, /^Not done: .*already has this title/)
assert.match((await run('edit_memory', { id: 's1' })).text, /^Not done/)
assert.match((await run('edit_memory', { id: 's1', scope: 'session' })).text, /already a session note; nothing changed/, 'a move to the same scope still answers')
const clash = await run('write_memory', { scope: 'session', title: 'Global fact number 7', content: 'same title as a global note' })
const partial = await run('edit_memory', { id: clash.id, append: 'more', scope: 'global' })
assert.equal(partial.ok, false)
assert.match(partial.text, /^Updated s\d+ .*: content\.\nNot moved: Global note g\d+ already has this title\. Merge s\d+ into it/, 'an edit that landed is reported even when the move fails')
await run('delete_memory', { id: clash.id })
assert.match((await run('edit_memory', { id: 's1', content: 'Staging is eu-west-2.', scope: 'global' })).text, /Updated s1 .*\n.*Moved s1 to global memory as g32/)
const twin = await run('write_memory', { scope: 'session', title: 'Global fact number 3', content: 'totally different words' })
assert.equal(twin.similar[0]?.title, 'Global fact number 3', 'the same title in the other scope is reported')
await run('delete_memory', { id: twin.id })
const listed = await run('read_memory', { query: 'staging' })
assert.equal(listed.count, 1)
assert.match(listed.text, /g32 Deploy target/)
const full = await run('read_memory', { id: 'g32, s99' })
assert.match(full.text, /## g32 · Deploy target[\s\S]*eu-west-2[\s\S]*No note s99 in this session/)
assert.match((await run('delete_memory', { id: 'g32 g31 q1' })).text, /Deleted g32 .*g31 .*\n"q1" is not a note id/)
const many = Array.from({ length: 52 }, (_, index) => `g${index + 100}`).join(' ')
assert.match((await run('read_memory', { id: many })).text, /Not handled, past the first 50 ids: g150, g151\./, 'ids past the cap are named, not dropped')
assert.deepEqual(idList('s1, g2;s1 g3'), ['s1', 'g2', 'g3'])
const log = store.activity(B)
assert.deepEqual(log.slice(0, 4).map(entry => entry.op), ['delete', 'delete', 'read', 'list'])

// ---- a long body is read in parts
const body = 'abcdefghij'.repeat(1000)
const longNote = { id: 's9', title: 'Long', scope: 'session', updated: 'u', updatedBy: 'agent', content: body }
const first = noteText(longNote, 0, 4000)
assert.ok(first.includes(body.slice(0, 4000)) && !first.includes(body.slice(0, 4001)))
assert.match(first, /Characters 0–4000 of 10000\. read_memory with id "s9" and offset 4000 continues\.\)$/)
assert.match(noteText(longNote, 8000, 4000), /\n\n…abc[a-j]*hij\n\n\(Characters 8000–10000 of 10000\.\)$/)
assert.match(noteText(longNote, 20000, 4000), /past its end/)
assert.ok(noteText(longNote, 0, 0).endsWith(body), 'readChars 0 shows the whole body')
assert.ok(noteText({ ...longNote, content: 'short' }, 0, 4000).endsWith('\n\nshort'), 'a short body has no part line')
const longWrite = await run('write_memory', { scope: 'session', title: 'Paste', content: body })
assert.equal(longWrite.ok, true, 'write_memory takes a long body')
assert.match((await run('read_memory', { id: longWrite.id, offset: 4000 })).text, /Characters 4000–8000 of 10000/)
await run('delete_memory', { id: longWrite.id })

// ---- the panel routes
const panel = panelRoutes({ store, config, ownerOfId: id => id })
const state = panel.state({ sessionId: A })
assert.equal(state.session.length, 3)
assert.equal(state.prompt, undefined, 'the card no longer ships the prompt text every poll')
assert.ok(state.paths.session.endsWith(join('sessions', A)), 'the card can show where this session lives')
assert.ok(state.paths.global.endsWith('global'))
assert.ok(state.paths.trash.endsWith('.trash'))
assert.deepEqual(panel.state({ sessionId: A, since: state.version }), { unchanged: true, version: state.version })
const saved = await panel.save({ sessionId: A, scope: 'session', title: 'From the card', content: 'typed by a person', tags: 'ui' })
assert.equal(saved.id, 's6')
assert.notEqual(panel.state({ sessionId: A, since: state.version }).unchanged, true, 'a change shows')
const promoted = await panel.save({ sessionId: A, id: 's6', scope: 'global', title: 'From the card', content: 'typed by a person, edited', tags: ['ui'] })
assert.match(promoted.id, /^g\d+$/)
assert.deepEqual((({ op, id, from, scope, actor }) => ({ op, id, from, scope, actor }))(store.activity(A)[0]), { op: 'move', id: promoted.id, from: 's6', scope: 'global', actor: 'user' }, 'the store logs its own changes')
assert.deepEqual(store.activity(A)[1].fields, ['content'])
const twinCard = await panel.save({ sessionId: A, scope: 'session', title: 'Global fact number 2', content: 'first' })
await assert.rejects(panel.save({ sessionId: A, id: twinCard.id, scope: 'global', title: 'Global fact number 2', content: 'second' }), /^Error: Saved, but not moved: Global note g\d+ already has this title/)
assert.equal(store.get(twinCard.id, A).content, 'second', 'the card keeps an edit whose move was refused')
await panel.delete({ sessionId: A, id: twinCard.id })
await panel.delete({ sessionId: A, id: promoted.id })
assert.throws(() => panel.state({ sessionId: '../etc' }), /Open a conversation/)
assert.equal(store.activity(A)[0].actor, 'user')

// ---- a hand-made file in the folder shows up; junk files do not
writeFileSync(join(home, 'global', 'g500.md'), 'Written by hand\nwith a body')
writeFileSync(join(home, 'global', 'notes.txt'), 'ignored')
assert.equal(store.get('g500', A).title, 'Written by hand')
writeFileSync(join(home, 'global', 'g500.md'), 'Rewritten by hand, longer now\nwith a body')
assert.equal(store.get('g500', A).title, 'Rewritten by hand, longer now', 'an edited file is read again')
assert.ok(!store.list('global').some(item => item.id === 'notes'))

// ---- owners: a subagent shares its parent's memory
const owners = new plugin.Owners()
assert.deepEqual(owners.ofAgent({ session: { id: 'root-1', header: {} } }), { owner: 'root-1', session: 'root-1' })
assert.equal(owners.ofAgent({ session: { id: 'child-1', header: { origin: 'subagent', parentSession: 'root-1' } } }).owner, 'root-1')
assert.equal(owners.ofAgent({ session: { id: 'grand-1', header: { origin: 'subagent', parentSession: 'child-1' } } }).owner, 'root-1')
assert.equal(owners.ofAgent({ session: { id: 'fork-1', header: { parentSession: 'root-1' } } }).owner, 'fork-1', 'an ordinary fork owns its own memory')

rmSync(home, { recursive: true, force: true })
console.log('smoke: ok')
