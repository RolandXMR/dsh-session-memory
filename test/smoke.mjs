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
const { renderIndex, indexLine, openingSentence } = await import('../lib/context.js')
const { similarNotes, searchNotes } = await import('../lib/similar.js')
const { createTools, idList, noteText, authorName } = await import('../lib/tools.js')
const { workspaceSlug, workspacePathOf, workspaceDirectoryOf } = await import('../lib/workspace.js')
const { panelRoutes } = await import('../lib/panel.js')
const plugin = await import('../index.js')

const config = plugin.readConfig({ maxSessionNotes: 4, maxWorkspaceNotes: 3, promptChars: 900 })
assert.equal(config.maxSessionNotes, 4)
assert.equal(config.maxWorkspaceNotes, 3)
assert.equal(config.maxGlobalNotes, 40)
assert.equal(plugin.readConfig({ maxSessionNotes: -1, home: 3 }).maxSessionNotes, 20, 'a negative limit is ignored, not clamped to nothing')
assert.equal(plugin.readConfig({}).maxWorkspaceNotes, 30, 'a scope refuses a new note at its own default')
assert.equal(resolveHome('~/.x'), home, 'the env variable wins')
{
  const savedEnv = process.env.DSH_SESSION_MEMORY_HOME
  delete process.env.DSH_SESSION_MEMORY_HOME
  assert.equal(resolveHome(''), resolveHome('~/.dsh-session-memory'), 'a blank home falls back to the default, not the working directory')
  assert.equal(resolveHome('   '), resolveHome('~/.dsh-session-memory'), 'and so does one with only spaces')
  if (savedEnv !== undefined) process.env.DSH_SESSION_MEMORY_HOME = savedEnv
}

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
const note = { id: 'w1', title: 'Use "pnpm": never npm', abstract: 'The lockfile is pnpm\'s; npm install rewrites it and breaks the build.', tags: ['tooling', 'repo'], created: 'c', updated: 'u', createdBy: 'agent', updatedBy: 'agent', session: A, workspace: W, content: 'Line one\n\n- two' }
assert.deepEqual(parseNote(formatNote(note), { id: 'w1', mtime: 'm' }), note)
const hand = parseNote('---\ntitle: Bare title here\ntags: a, b\n---\nbody', { id: 'g9', mtime: 'm' })
assert.equal(hand.title, 'Bare title here')
assert.deepEqual(hand.tags, ['a', 'b'])
assert.equal(hand.createdBy, 'unknown', 'a file written outside the plugin has no author to name')
assert.equal(parseNote('# Heading only\ntext', { id: 'g2', mtime: 'm' }).title, 'Heading only')
assert.equal(parseNote('---\ntitle: Older note\nupdatedBy: "agent"\n---\nbody from before digests', { id: 'g6', mtime: 'm' }).updatedBy, 'agent', 'a note written before the digest keeps the author it recorded')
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

// ---- a note is three parts: a title, an abstract, and a body
const D = 'session-dddd-4444'
const atD = { session: D, workspace: W }
const metaD = { actor: 'agent', session: D }
assert.doesNotMatch(formatNote({ id: 'g7', title: 'T', abstract: '   ', created: 'c', updated: 'u', content: 'b' }), /abstract/, 'an empty abstract is not written to the file')
assert.equal(parseNote('---\ntitle: T\nabstract: "Said\\non one line"\n---\nbody', { id: 'g8', mtime: 'm' }).abstract, 'Said on one line', 'an abstract is flattened to one line, however it was written')
const withAbstract = await store.create('session', atD, { title: 'Retry rule', abstract: 'Retrying a 4xx is pointless: fail fast and say why.', content: 'A 4xx will fail again; only 5xx and timeouts are worth another attempt.' }, metaD)
assert.equal(withAbstract.note.abstract, 'Retrying a 4xx is pointless: fail fast and say why.')
assert.match(readFileSync(join(store.dirOf('session', atD), `${withAbstract.note.id}.md`), 'utf8'), /\nabstract: "Retrying a 4xx/, 'the abstract lives in the front matter')
assert.match(indexLine(withAbstract.note, 120), new RegExp(`^- ${withAbstract.note.id} Retry rule — Retrying a 4xx is pointless: fail fast and say why\\.$`), 'the index shows the abstract as written')
assert.match(indexLine({ ...withAbstract.note, abstract: 'x'.repeat(200) }, 40), / — x{200}$/, 'the index never cuts an abstract: the writer already checked its length')
const plainNote = await store.create('session', atD, { title: 'Old note', content: '2026-12-10 the census finished. Everything else follows in this body, and it goes on.' }, metaD)
assert.equal(plainNote.note.abstract, undefined, 'a note may have no abstract at all')
assert.equal(indexLine(plainNote.note, 120), `- ${plainNote.note.id} Old note — ${plainNote.note.content}`, 'a short body stands in for the missing abstract whole')
assert.equal(indexLine(plainNote.note, 60), `- ${plainNote.note.id} Old note — 2026-12-10 the census finished.`, 'a long one is cut at a sentence end')
assert.equal(openingSentence('Done. The real point is here and it is long enough to matter.', 40), 'Done. The real point is here and it is…', 'a two-word opener is not the summary, so the budget is spent on the text instead')
await assert.rejects(store.create('session', atD, { title: 'Too long', abstract: 'x'.repeat(201), content: 'b' }, metaD), /abstract has 201 characters; the limit is 200/, 'the abstract is measured when it is written')
const wasUpdated = store.get(withAbstract.note.id, atD).updated
const rewritten = await store.update(withAbstract.note.id, atD, { abstract: 'Fail fast on 4xx.' }, { actor: 'user', session: D })
assert.deepEqual(rewritten.changed, ['abstract'])
assert.equal(store.get(withAbstract.note.id, atD).updated, wasUpdated, 'rewriting the abstract alone does not move the note in the lists')
assert.equal(store.get(withAbstract.note.id, atD).updatedBy, 'agent', 'and does not claim a new editor')
assert.match(indexLine(store.get(withAbstract.note.id, atD), 120), /— Fail fast on 4xx\.$/)
assert.deepEqual((await store.update(withAbstract.note.id, atD, { abstract: '  ' }, { actor: 'user', session: D })).changed, ['abstract'])
assert.equal(store.get(withAbstract.note.id, atD).abstract, undefined, 'a blank abstract clears it')
assert.equal(indexLine(store.get(withAbstract.note.id, atD), 120), `- ${withAbstract.note.id} Retry rule — A 4xx will fail again; only 5xx and timeouts are worth another attempt.`, 'and the first sentence takes over again')
assert.deepEqual((await store.update(withAbstract.note.id, atD, { content: 'Only 5xx retries.' }, { actor: 'user', session: D })).changed, ['content'], 'a body edit leaves the abstract alone')
assert.equal(store.get(withAbstract.note.id, atD).abstract, undefined)
const withTags = await store.create('session', atD, { title: 'Searchable', abstract: 'The kwidgit flag turns it off.', content: 'Nothing about that word in the body.' }, metaD)
assert.equal(searchNotes('kwidgit', [withTags.note]).length, 1, 'search looks in the abstract too')
assert.equal(similarNotes({ title: '', content: 'kwidgit' }, [withTags.note], 0.03).length, 1, 'and so does the likeness test')
assert.equal(similarNotes({ title: '', content: 'kwidgit' }, [plainNote.note], 0.03).length, 0, 'a note that never says the word still does not match')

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
assert.match(tools.read_memory.description, /at most 4000 characters of body per call/, 'the default read limit is in the tool description')
const unlimitedRead = createTools({ store, config: { ...config, readChars: 0 }, originOf: exec => ({ session: exec.owner }) }).find(tool => tool.name === 'read_memory')
assert.match(unlimitedRead.description, /the whole body, however long/, 'readChars 0 says the whole body, not "at most 0 characters"')
assert.doesNotMatch(unlimitedRead.description, /at most 0 characters/)
assert.doesNotMatch(unlimitedRead.parameters.properties.offset.description, /longer than 0 characters/)
assert.match((await run('write_memory', { scope: 'session', title: 'No abstract', content: 'x' })).text, /^Not done: abstract is required/, 'write_memory asks for the three parts')
assert.match((await run('write_memory', { scope: 'session', title: 'Long abstract', abstract: 'x'.repeat(201), content: 'x' })).text, /^Not done: abstract has 201 characters/, 'and measures the abstract before saving')
const written = await run('write_memory', { scope: 'session', title: 'Deploy target', abstract: 'Staging deploys go to eu-west-1; production is us-east-1.', content: 'Staging is eu-west-1.', tags: 'ops, aws' })
assert.equal(written.id, 's1')
assert.equal(store.get('s1', atB).abstract, 'Staging deploys go to eu-west-1; production is us-east-1.')
assert.match((await run('edit_memory', { id: 's1', append: 'Confirmed with ops.' })).text, /The abstract is unchanged\. If the body no longer says what it said/, 'an edit that moves the body on is told about the abstract')
assert.match((await run('write_memory', { scope: 'session', title: 'Deploy target', abstract: 'Dup.', content: 'again' })).text, /^Not done: .*already has this title/)
assert.match((await run('edit_memory', { id: 's1' })).text, /^Not done/)
assert.match((await run('edit_memory', { id: 's1', scope: 'session' })).text, /already a session note; nothing changed/, 'a move to the same scope still answers')
const clash = await run('write_memory', { scope: 'session', title: 'Global fact number 7', abstract: 'A title a global note already holds.', content: 'same title as a global note' })
const partial = await run('edit_memory', { id: clash.id, append: 'more', scope: 'global' })
assert.equal(partial.ok, false)
assert.match(partial.text, /^Updated s\d+ .*: content\.\nNot moved: Global note g\d+ already has this title\. Merge s\d+ into it/, 'an edit that landed is reported even when the move fails')
await run('delete_memory', { id: clash.id })
assert.match((await run('edit_memory', { id: 's1', content: 'Staging is eu-west-2.', scope: 'global' })).text, /Updated s1 .*\n.*Moved s1 to global memory as g32/)
const twin = await run('write_memory', { scope: 'session', title: 'Global fact number 3', abstract: 'Words that say nothing on purpose.', content: 'totally different words' })
assert.equal(twin.similar[0]?.title, 'Global fact number 3', 'the same title in another scope is reported')
await run('delete_memory', { id: twin.id })
const listed = await run('read_memory', { query: 'staging' })
assert.equal(listed.count, 1)
assert.match(listed.text, /g32 Deploy target/)
const full = await run('read_memory', { id: 'g32, s99' })
assert.match(full.text, /## g32 · Deploy target[\s\S]*Staging deploys go to eu-west-1[\s\S]*eu-west-2[\s\S]*No note s99 in this session/, 'read_memory shows the abstract before the body')
assert.match((await run('delete_memory', { id: 'g32 g31 q1' })).text, /Deleted g32 .*g31 .*\n"q1" is not a note id/)
const many = Array.from({ length: 52 }, (_, index) => `g${index + 100}`).join(' ')
assert.match((await run('read_memory', { id: many })).text, /Not handled, past the first 50 ids: g150, g151\./, 'ids past the cap are named, not dropped')
assert.deepEqual(idList('s1, g2;s1 g3'), ['s1', 'g2', 'g3'])
const log = store.activity(B)
assert.deepEqual(log.slice(0, 4).map(entry => entry.op), ['delete', 'delete', 'read', 'list'])

// ---- the tools know the workspace scope
const ours = await run('write_memory', { scope: 'workspace', title: 'The card is a plugin', abstract: 'The side card is a DSH plugin with a browser half and a host half.', content: 'client.js is the browser half; there is no build step.', tags: ['ui'] })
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
const noWorkspace = await tools.write_memory.execute({ scope: 'workspace', title: 'No folder', abstract: 'Nothing to attach this to.', content: 'x' }, { owner: B })
assert.match(noWorkspace.text, /^Not done: Workspace memory needs a workspace/, 'a conversation without a workspace is refused, not silently dropped')

// ---- who wrote a change: the writing session's name, a person, or nobody we know
const T = 'session-eeee-5555'
const atT = { session: T, workspace: W }
const namedTools = createTools({
  store,
  config,
  originOf: exec => ({ session: exec.session, agentSession: exec.agentSession ?? exec.session, workspace: exec.workspace }),
  identityOf: exec => ({ session: exec.agentSession ?? exec.session, name: exec.name }),
})
const namedRun = (name, args, exec = { session: T, workspace: W, name: 'Refine Plugin' }) => namedTools.find(tool => tool.name === name).execute(args, exec)
const signed = await namedRun('write_memory', { scope: 'session', title: 'Says who', abstract: 'A note records the agent that wrote it, by name.', content: 'body' })
const signedFile = join(store.dirOf('session', atT), `${signed.id}.md`)
const signedText = readFileSync(signedFile, 'utf8')
assert.match(signedText, /createdBy: "agent"\ncreatedByName: "Refine Plugin"\nupdatedBy: "agent"\nupdatedByName: "Refine Plugin"/, 'the file itself says which agent wrote it')
assert.equal(store.get(signed.id, atT).updatedByName, 'Refine Plugin')
assert.match(noteText(store.get(signed.id, atT), 0, 100), /updated \S+ by Refine Plugin/, 'read_memory names the agent instead of saying "by agent"')
assert.deepEqual((({ actor, author, authorSession }) => ({ actor, author, authorSession }))(store.activity(T)[0]), { actor: 'agent', author: 'Refine Plugin', authorSession: T }, 'the activity log names the session that wrote the note')
const anonymous = await namedRun('write_memory', { scope: 'session', title: 'No name yet', abstract: 'The host could not say what this session is called.', content: 'b' }, { session: T, workspace: W })
assert.equal(store.get(anonymous.id, atT).updatedByName, undefined)
assert.equal(authorName(store.get(anonymous.id, atT)), 'agent', 'an agent with no name still reads as an agent')
// A file edited outside the plugin: the text stands, the author is not knowable,
// and the file's own timestamp is when the change happened.
const handEdited = store.get(signed.id, atT).content.replace('body', 'body, edited by hand')
writeFileSync(signedFile, readFileSync(signedFile, 'utf8').replace('body', 'body, edited by hand'))
const outside = store.get(signed.id, atT)
assert.equal(outside.content, handEdited, 'what a person wrote is what memory holds')
assert.equal(outside.updatedBy, 'unknown', 'an edit the plugin never saw has no author')
assert.equal(outside.updatedByName, undefined, 'and no name survives it')
assert.equal(authorName(outside), 'unknown')
// The same text written again through the plugin is a change of its own: it
// recomputes the digest and takes back the author.
writeFileSync(signedFile, formatNote({ ...outside, updatedBy: 'agent', updatedByName: 'Refine Plugin' }))
assert.equal(store.get(signed.id, atT).updatedByName, 'Refine Plugin', 'a save through the plugin says who saved it again')
assert.equal(store.get(signed.id, atT).updatedBy, 'agent', 'and does not read as an outside edit')
// The name goes with the role: a person's edit does not wear the agent's name.
const personEdit = await store.update(signed.id, atT, { content: 'a person rewrote this instead' }, { actor: 'user', session: T })
assert.equal(personEdit.note.updatedBy, 'user')
assert.equal(personEdit.note.updatedByName, undefined)

// ---- what the card calls the writer, read out of the browser half
const clientSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const entryAuthorText = clientSource.slice(clientSource.indexOf('function entryAuthor('), clientSource.indexOf('function entryParts('))
const entryAuthor = new Function('entry', 't', `${entryAuthorText}\nreturn entryAuthor(entry, t)`)
const word = key => key
assert.equal(entryAuthor({ actor: 'agent', author: 'Refine Plugin' }, word), 'Refine Plugin', 'a row is named after the session that wrote it')
assert.equal(entryAuthor({ actor: 'agent' }, word), 'actor.agent', 'a row with no name still says an agent did it')
assert.equal(entryAuthor({ actor: 'user' }, word), 'actor.user', 'the card says a person did it')
assert.equal(entryAuthor({ actor: 'unknown' }, word), 'actor.unknown', 'and says so when nothing could tell')
assert.ok(clientSource.includes("'actor.unknown': '未知来源'") && clientSource.includes("'by.named': '{name} 修改'"), 'both languages carry the new words')
const showsAuthorText = clientSource.slice(clientSource.indexOf('function showsAuthor('), clientSource.indexOf('function NoteCard('))
const showsAuthor = new Function('note', 'sessionId', `${showsAuthorText}\nreturn showsAuthor(note, sessionId)`)
assert.equal(showsAuthor({ scope: 'session', session: A, updatedBy: 'agent', updatedByName: 'Mine' }, A), false, 'this conversation\'s own edit to its session note is not news')
assert.equal(showsAuthor({ scope: 'session', session: A, updatedBy: 'agent', updatedByName: 'Other' }, B), true, 'an agent from another conversation is named')
assert.equal(showsAuthor({ scope: 'workspace', session: A, updatedBy: 'agent', updatedByName: 'Another' }, A), true, 'a named editor of a shared note is always named, since the session field holds its creator')
assert.equal(showsAuthor({ scope: 'global', session: A, updatedBy: 'user' }, A), true, 'a person\'s edit is named')
assert.equal(showsAuthor({ scope: 'session', session: A, updatedBy: 'agent' }, A), false, 'an unnamed agent stays quiet')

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
const longWrite = await run('write_memory', { scope: 'session', title: 'Paste', abstract: 'Ten thousand characters of abcdefghij.', content: body })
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
assert.equal(state.limits.maxAbstractChars, 200)
assert.deepEqual(panel.state({ sessionId: A, since: state.version }), { unchanged: true, version: state.version })
const saved = await panel.save({ sessionId: A, scope: 'session', title: 'From the card', abstract: 'Typed into the card by a person.', content: 'typed by a person', tags: 'ui' })
assert.equal(saved.id, 's6')
assert.equal(panel.state({ sessionId: A }).session.find(item => item.id === 's6').abstract, 'Typed into the card by a person.', 'the card saves and shows an abstract')
assert.equal(store.get(saved.id, atA).createdBy, 'user', 'a note typed into the card belongs to the person')
assert.equal(store.get(saved.id, atA).createdByName, undefined)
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
const noRegistry = {
  get: name => name === 'workspaceRegistry' ? { list: () => [] } : name === 'sessions' ? { get: id => id === 'live-1' ? { header: { cwd: W } } : undefined } : undefined,
}
assert.equal(workspacePathOf(noRegistry, 'live-1'), W, 'an unlisted live session falls back to its header cwd even when only its id is known')
assert.equal(workspacePathOf(noRegistry, 'gone-1'), undefined, 'an unknown unlisted session has no folder')
assert.equal(workspacePathOf({ get: () => undefined }, 'live-1'), undefined, 'a host without those services has no folder either')

// ---- DSH 0.4: a workspace owns an environment instead of a path on the record
const envRegistry = {
  list: () => [
    { id: 'ws-a', defaultEnvironmentId: 'env-a', sessionIds: ['live-2'] },
    { id: 'ws-b', defaultEnvironmentId: 'env-b', sessionIds: ['live-3'] },
  ],
  environments: {
    mainDirectory: id => {
      if (id === 'env-a') return '/Users/tester/a'
      if (id === 'env-b') return W
      throw new Error(`no environment has the id '${id}'`)
    },
  },
}
const registryCtx = registry => ({
  get: name => name === 'workspaceRegistry' ? registry : name === 'sessions'
    ? { get: id => id === 'live-1' ? { header: { cwd: W } } : id === 'live-3' ? { header: { cwd: W2 } } : undefined }
    : undefined,
})
assert.equal(workspacePathOf(registryCtx(envRegistry), 'live-2'), '/Users/tester/a', 'a DSH 0.4 workspace is found through its default environment')
assert.equal(workspacePathOf(registryCtx(envRegistry), 'live-3'), W, 'the environment lookup picks the workspace that accounts the session, not the first one')
assert.equal(workspacePathOf(registryCtx({ ...envRegistry, list: () => [{ path: W, sessionIds: ['live-3'] }] }), 'live-3'), W, 'the 0.3 shape (workspace.path) still answers, ahead of the header cwd')
assert.equal(workspaceDirectoryOf({ environments: { mainDirectory: () => W } }, { defaultEnvironmentId: 'env-b' }), W)
assert.equal(workspaceDirectoryOf({ environments: { mainDirectory: () => undefined } }, { defaultEnvironmentId: 'env-empty', path: W }), W, 'an empty environment answer falls back to the recorded path')
const goneEnvironment = {
  list: () => [{ defaultEnvironmentId: 'env-gone', sessionIds: ['live-3'] }],
  environments: { mainDirectory: () => { throw new Error('ENVIRONMENT_UNKNOWN') } },
}
assert.equal(workspacePathOf(registryCtx(goneEnvironment), 'live-3'), W2, 'a workspace whose environment is gone falls back to the live session header')
assert.equal(workspacePathOf(registryCtx({ list: () => [{ sessionIds: ['live-3'] }] }), 'live-3'), W2, 'a workspace record with neither field falls back to the header')
assert.equal(workspacePathOf(registryCtx({ list: () => [{ defaultEnvironmentId: 'env-b', sessionIds: ['live-9'] }], environments: envRegistry.environments }), 'live-9'), W, 'a listed session uses the registry environment even when no header exists')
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

// ---- a store call may leave meta out; it still records the plain role
const N = 'session-nometa-9999'
const atN = { session: N, workspace: W2 }
const unnamed = await store.create('session', atN, { title: 'No meta', abstract: 'A call without meta still saves.', content: 'body' })
assert.equal(unnamed.note.createdBy, 'agent')
assert.equal((await store.update(unnamed.note.id, atN, { content: 'changed' })).note.updatedBy, 'agent')
assert.match((await store.move(unnamed.note.id, atN, 'global')).note.id, /^g\d+$/, 'create, update, and move do not require meta')

rmSync(home, { recursive: true, force: true })
console.log('smoke: ok')
