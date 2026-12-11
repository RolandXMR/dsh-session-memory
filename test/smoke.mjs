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
const { workspaceSlug } = await import('../lib/workspace.js')
const { panelRoutes } = await import('../lib/panel.js')
const plugin = await import('../index.js')

const config = plugin.readConfig({ maxSessionNotes: 4, maxWorkspaceNotes: 3, promptChars: 900 })
assert.equal(config.maxSessionNotes, 4)
assert.equal(config.maxWorkspaceNotes, 3)
assert.equal(config.maxGlobalNotes, 40)
assert.equal(plugin.readConfig({ maxSessionNotes: -1, home: 3 }).maxSessionNotes, 20, 'a negative limit is ignored, not clamped to nothing')
assert.equal(plugin.readConfig({}).maxWorkspaceNotes, 30, 'a scope refuses a new note at its own default')
assert.equal(resolveHome('~/.x'), home, 'the env variable wins')

const store = new MemoryStore(home, config)
const A = 'session-aaaa-1111'
const B = 'session-bbbb-2222'
// Two folders, so a workspace scope can be told apart from the session and from
// another workspace. A scope is addressed by an origin: { session, workspace }.
const W = '/Users/tester/proj'
const W2 = '/Users/tester/other'
const atA = { session: A, workspace: W }
const atB = { session: B, workspace: W }
const agentMeta = { actor: 'agent', session: A }

// ---- note format round trip, and hand-written files
const note = { id: 'w1', title: 'Use "pnpm": never npm', tags: ['tooling', 'repo'], created: 'c', updated: 'u', createdBy: 'agent', updatedBy: 'agent', session: A, workspace: W, content: 'Line one\n\n- two' }
assert.deepEqual(parseNote(formatNote(note), { id: 'w1', mtime: 'm' }), note)
const hand = parseNote('---\ntitle: Bare title here\ntags: a, b\n---\nbody', { id: 'g9', mtime: 'm' })
assert.equal(hand.title, 'Bare title here')
assert.deepEqual(hand.tags, ['a', 'b'])
assert.equal(hand.createdBy, 'user')
assert.equal(parseNote('# Heading only\ntext', { id: 'g2', mtime: 'm' }).title, 'Heading only')
assert.deepEqual(cleanTags(' ops, AWS ,aws,, '), ['ops', 'AWS'], 'a comma string is tags too')

// ---- create, duplicates, likeness, capacity
const s1 = await store.create('session', atA, { title: 'Build with pnpm', content: 'The repo uses pnpm workspaces; npm install breaks the lockfile.', tags: ['tooling'] }, agentMeta)
assert.equal(s1.note.id, 's1')
assert.deepEqual(s1.similar, [])
await assert.rejects(store.create('session', atA, { title: 'build with PNPM.', content: 'x' }, agentMeta), /already has this title/)
const s2 = await store.create('session', atA, { title: 'Lockfile rule', content: 'The repo uses pnpm workspaces; npm install breaks the lockfile badly.' }, agentMeta)
assert.equal(s2.note.id, 's2')
assert.equal(s2.similar[0]?.id, 's1', 'a restatement is reported')
await assert.rejects(store.create('session', atA, { title: 'x'.repeat(121), content: 'y' }, agentMeta), MemoryError)
const long = 'word '.repeat(3000).trim()
const big = await store.create('session', { session: 'session-cccc-3333', workspace: W }, { title: 'A long note', content: long }, agentMeta)
assert.equal(store.get(big.note.id, { session: 'session-cccc-3333', workspace: W }).content, long, 'a long body is saved whole')
await assert.rejects(store.create('session', atA, { title: 'two\nlines', content: 'y' }, agentMeta), /one line/)
await assert.rejects(store.create('session', undefined, { title: 't', content: 'y' }, agentMeta), /needs a conversation/)
await assert.rejects(store.create('session', {}, { title: 't', content: 'y' }, agentMeta), /needs a conversation/)
await store.create('session', atA, { title: 'Third', content: 'c3' }, agentMeta)
await store.create('session', atA, { title: 'Fourth', content: 'c4' }, agentMeta)
await assert.rejects(store.create('session', atA, { title: 'Fifth', content: 'c5' }, agentMeta), /Session memory is full/)

// ---- CJK likeness and search
const cjk = similarNotes({ title: '用户偏好中文回答', content: '回答问题时使用中文' }, [{ id: 'g1', title: '用户偏好', content: '用户希望用中文回答问题' }], 0.2)
assert.equal(cjk.length, 1)
assert.equal(searchNotes('lockfile', [s1.note, s2.note]).length, 2)
assert.equal(searchNotes('pnpm lockfile', [s1.note, { id: 's9', title: 'Other', content: 'pnpm only' }]).length, 1)

// ---- update, append, no-op
const edited = await store.update('s1', atA, { append: 'Run pnpm -w build.', tags: ['tooling', 'build'] }, { actor: 'user', session: A })
assert.deepEqual(edited.changed, ['content', 'tags'])
assert.match(store.get('s1', atA).content, /Run pnpm -w build\.$/)
assert.equal(store.get('s1', atA).updatedBy, 'user')
assert.deepEqual((await store.update('s1', atA, { title: 'Build with pnpm' }, agentMeta)).changed, [])
await assert.rejects(store.update('s1', atA, { title: 'Third' }, agentMeta), /already has that title/)
await assert.rejects(store.update('s7', atA, { title: 'z' }, agentMeta), /no note s7/)
await assert.rejects(store.update('x7', atA, { title: 'z' }, agentMeta), /not a note id/)

// ---- move and delete; ids are never reused
const moved = await store.move('s1', atA, 'global', agentMeta)
assert.equal(moved.note.id, 'g1')
assert.equal(store.get('s1', atA), undefined)
assert.equal(store.get('g1', atB).title, 'Build with pnpm', 'global notes are seen by every session')
assert.equal((await store.remove('s4', atA)).id, 's4')
const s5 = await store.create('session', atA, { title: 'After delete', content: 'c' }, agentMeta)
assert.equal(s5.note.id, 's5', 'a deleted id is not handed out again')
assert.equal(readdirSync(join(home, '.trash', 'sessions', A)).length, 2)
assert.equal(store.list('session', atB).length, 0, 'sessions do not see each other')

// ---- the prompt index: budget, order, overflow
for (let index = 0; index < 30; index += 1) {
  await store.create('global', atB, { title: `Global fact number ${index}`, content: `Some body text for fact ${index} `.repeat(6) }, { actor: 'agent', session: B })
}
const text = renderIndex({ session: store.list('session', atA), global: store.list('global') }, config)
assert.ok(text.length <= config.promptChars, `index stays within its budget (${text.length})`)
assert.ok(renderIndex({ session: store.list('session', atA), global: store.list('global') }, { ...config, promptChars: 3000 }).length <= 3000)
assert.ok(text.indexOf('Session notes') < text.indexOf('Global notes'))
assert.match(text, /- s5 After delete — c/)
assert.match(text, /older global notes not listed/)
assert.equal(renderIndex({}, config), '')
assert.equal(renderIndex({ session: [], workspace: [], global: [] }, config), '')
assert.equal(renderIndex({ session: store.list('session', atA) }, { ...config, promptChars: 0 }), '')

// Three sections, narrowest first, so a session can tell its own notes from its
// workspace's and from everything else.
const trio = renderIndex({
  session: [{ id: 's9', title: 'Mine', tags: [], updated: 'u', content: 'one' }],
  workspace: [{ id: 'w4', title: 'Ours', tags: [], updated: 'u', content: 'two' }],
  global: [{ id: 'g9', title: 'Everywhere', tags: [], updated: 'u', content: 'three' }],
}, { promptChars: 3000, previewChars: 40 })
assert.match(trio, /Session notes \(1\):\n- s9 Mine — one\n\nWorkspace notes \(1\):\n- w4 Ours — two\n\nGlobal notes \(1\):\n- g9 Everywhere — three$/)
assert.match(trio, /w-ids to every session in this workspace/)
const packed = renderIndex({
  session: Array.from({ length: 40 }, (_, index) => ({ id: `s${index + 1}`, title: `Session fact ${index}`, tags: [], updated: 'u', content: 'body '.repeat(20) })),
  workspace: Array.from({ length: 40 }, (_, index) => ({ id: `w${index + 1}`, title: `Workspace fact ${index}`, tags: [], updated: 'u', content: 'body '.repeat(20) })),
  global: Array.from({ length: 40 }, (_, index) => ({ id: `g${index + 1}`, title: `Global fact ${index}`, tags: [], updated: 'u', content: 'body '.repeat(20) })),
}, { promptChars: 2000, previewChars: 120 })
assert.ok(packed.length <= 2000, `three sections stay within the budget (${packed.length})`)
assert.match(packed, /Session notes \(40\):/)
assert.match(packed, /Workspace notes \(40\):/)
assert.match(packed, /Global notes \(40\):/)
assert.match(packed, /- s1 Session fact 0/, 'this conversation keeps the first lines')

// ---- the tools, through a fake exec
const tools = Object.fromEntries(createTools({ store, config, originOf: exec => ({ session: exec.owner, agentSession: exec.owner, workspace: exec.workspace }) }).map(tool => [tool.name, tool]))
const run = (name, args, owner = B, workspace = W) => tools[name].execute(args, { owner, workspace })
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
assert.equal(twin.similar[0]?.title, 'Global fact number 3', 'the same title in another scope is reported')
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

// ---- the tools know the workspace scope
const ours = await run('write_memory', { scope: 'workspace', title: 'The card is a plugin', content: 'client.js is the browser half; there is no build step.', tags: ['ui'] })
assert.equal(ours.scope, 'workspace')
assert.match(ours.id, /^w\d+$/)
assert.match((await run('read_memory', { scope: 'workspace' })).text, /The card is a plugin .*\(workspace, /)
assert.match((await run('read_memory', { id: ours.id })).text, /scope: workspace/)
assert.match((await run('read_memory', { id: 'w999' })).text, /No note w999 in this workspace/)
assert.match((await run('edit_memory', { id: ours.id, scope: 'workspace' })).text, /already a workspace note; nothing changed/)
const toGlobal = await run('edit_memory', { id: ours.id, append: 'Moved on purpose.', scope: 'global' })
assert.match(toGlobal.text, /Moved w\d+ to global memory as g\d+/)
assert.equal(toGlobal.ok, true)
assert.equal(store.get(ours.id, atA), undefined, 'the workspace id is retired once the note moves')
const noWorkspace = await tools.write_memory.execute({ scope: 'workspace', title: 'No folder', content: 'x' }, { owner: B })
assert.match(noWorkspace.text, /^Not done: Workspace memory needs a workspace/, 'a conversation without a workspace is refused, not silently dropped')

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
const panel = panelRoutes({ store, config, originOfId: id => ({ session: id, workspace: W }) })
const state = panel.state({ sessionId: A })
assert.equal(state.session.length, 3)
assert.deepEqual(state.workspace, [], 'the panel lists the workspace scope too')
assert.equal(state.workspacePath, W, 'the card can say which folder the workspace is')
assert.equal(state.prompt, undefined, 'the card no longer ships the prompt text every poll')
assert.ok(state.paths.session.endsWith(join('sessions', A)), 'the card can show where this session lives')
assert.ok(state.paths.workspace.endsWith(join('workspaces', 'Users-tester-proj')), 'and where its workspace lives')
assert.ok(state.paths.global.endsWith('global'))
assert.ok(state.paths.trash.endsWith('.trash'))
assert.equal(state.limits.maxWorkspaceNotes, 3)
assert.deepEqual(panel.state({ sessionId: A, since: state.version }), { unchanged: true, version: state.version })
const saved = await panel.save({ sessionId: A, scope: 'session', title: 'From the card', content: 'typed by a person', tags: 'ui' })
assert.equal(saved.id, 's6')
assert.notEqual(panel.state({ sessionId: A, since: state.version }).unchanged, true, 'a change shows')
const inWorkspace = await panel.save({ sessionId: A, scope: 'workspace', title: 'Saved into the workspace', content: 'one folder, every session in it' })
assert.match(inWorkspace.id, /^w\d+$/)
assert.equal(panel.state({ sessionId: A }).workspace.length, 1, 'a note saved as a workspace note is listed there')
const promoted = await panel.save({ sessionId: A, id: 's6', scope: 'global', title: 'From the card', content: 'typed by a person, edited', tags: ['ui'] })
assert.match(promoted.id, /^g\d+$/)
assert.deepEqual((({ op, id, from, scope, actor }) => ({ op, id, from, scope, actor }))(store.activity(A)[0]), { op: 'move', id: promoted.id, from: 's6', scope: 'global', actor: 'user' }, 'the store logs its own changes')
assert.deepEqual(store.activity(A)[1].fields, ['content'])
const twinCard = await panel.save({ sessionId: A, scope: 'session', title: 'Global fact number 2', content: 'first' })
await assert.rejects(panel.save({ sessionId: A, id: twinCard.id, scope: 'global', title: 'Global fact number 2', content: 'second' }), /^Error: Saved, but not moved: Global note g\d+ already has this title/)
assert.equal(store.get(twinCard.id, atA).content, 'second', 'the card keeps an edit whose move was refused')
await panel.delete({ sessionId: A, id: twinCard.id })
await panel.delete({ sessionId: A, id: promoted.id })
await panel.delete({ sessionId: A, id: inWorkspace.id })
assert.throws(() => panel.state({ sessionId: '../etc' }), /Open a conversation/)
assert.equal(store.activity(A)[0].actor, 'user')

// ---- a hand-made file in the folder shows up; junk files do not
writeFileSync(join(home, 'global', 'g500.md'), 'Written by hand\nwith a body')
writeFileSync(join(home, 'global', 'notes.txt'), 'ignored')
assert.equal(store.get('g500', atA).title, 'Written by hand')
writeFileSync(join(home, 'global', 'g500.md'), 'Rewritten by hand, longer now\nwith a body')
assert.equal(store.get('g500', atA).title, 'Rewritten by hand, longer now', 'an edited file is read again')
assert.ok(!store.list('global').some(item => item.id === 'notes'))

// ---- workspace memory: one folder, every session in it
mkdirSync(join(home, 'workspaces', 'Users-tester-proj'), { recursive: true })
const w1 = await store.create('workspace', atA, { title: 'Builds with pnpm -w build', content: 'The repo builds with pnpm -w build; npm breaks the lockfile.' }, agentMeta)
assert.equal(w1.note.id, 'w3', 'the workspace id counter counts what the folder has seen, not the session')
assert.equal(w1.note.workspace, W, 'a workspace note records the folder it belongs to')
assert.match(readFileSync(join(store.dirOf('workspace', atA), 'w3.md'), 'utf8'), /workspace: "\/Users\/tester\/proj"/)
assert.equal(store.list('workspace', atB).length, 1, 'a second session in the same folder sees it')
assert.equal(store.list('workspace', { session: B, workspace: W2 }).length, 0, 'another workspace does not')
assert.equal(store.list('workspace', { session: B }).length, 0, 'a conversation with no workspace sees none')
assert.equal(store.dirOf('workspace', atB), store.dirOf('workspace', atA), 'the folder is the workspace, not the session')
assert.equal(workspaceSlug('/Users/tester/proj'), 'Users-tester-proj')
assert.equal(workspaceSlug('/Users/tester/proj/'), 'Users-tester-proj', 'a trailing slash is the same folder')
assert.equal(workspaceSlug('/Users/tester/proj'), workspaceSlug('/Users/tester/proj/.'), 'a dot segment is the same folder')
assert.equal(workspaceSlug(''), '')
assert.equal(workspaceSlug('/a b/c'), 'a_b-c', 'characters a path may hold but a folder name should not become underscores')
assert.ok(workspaceSlug(`/${'deep/'.repeat(40)}name`).length <= 100, 'a very long path keeps a short folder name')
await assert.rejects(store.create('workspace', { session: A }, { title: 'Orphan', content: 'c' }, agentMeta), /needs a workspace/)
await store.create('workspace', atB, { title: 'Tests run with node test/smoke.mjs', content: 'No test runner beyond the file.' }, { actor: 'agent', session: B })
const third = await store.create('workspace', atA, { title: 'Third workspace note', content: 'c3' }, agentMeta)
assert.equal(third.note.id, 'w5')
await assert.rejects(store.create('workspace', atA, { title: 'Fourth', content: 'c4' }, agentMeta), /Workspace memory is full \(3 notes\)/)
const promotedNote = await store.move('w3', atA, 'global', agentMeta)
assert.match(promotedNote.note.id, /^g\d+$/)
assert.equal(promotedNote.note.workspace, undefined, 'global memory keeps no workspace')
assert.equal(store.get(promotedNote.note.id, atB).title, 'Builds with pnpm -w build')
await store.remove('w4', atB, { actor: 'user', session: B })
// w1 and w3 moved on to global memory, w2 the card deleted, w4 deleted here:
// every retired id keeps its file in the trash, so nothing is lost.
assert.equal(readdirSync(join(home, '.trash', 'workspaces', 'Users-tester-proj')).length, 4, 'a deleted workspace note is recoverable from the trash')

// ---- owners: a subagent shares its parent's memory
const owners = new plugin.Owners()
assert.deepEqual(owners.ofAgent({ session: { id: 'root-1', header: {} } }), { owner: 'root-1', session: 'root-1' })
assert.equal(owners.ofAgent({ session: { id: 'child-1', header: { origin: 'subagent', parentSession: 'root-1' } } }).owner, 'root-1')
assert.equal(owners.ofAgent({ session: { id: 'grand-1', header: { origin: 'subagent', parentSession: 'child-1' } } }).owner, 'root-1')
assert.equal(owners.ofAgent({ session: { id: 'fork-1', header: { parentSession: 'root-1' } } }).owner, 'fork-1', 'an ordinary fork owns its own memory')

rmSync(home, { recursive: true, force: true })
console.log('smoke: ok')
