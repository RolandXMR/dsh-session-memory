/**
 * dsh-session-memory — browser half: the Memory side card.
 *
 * A "Memory" tab in Better Sidebar's side card (beside Files, Tasks, and
 * Side chat), or in DSH's own right sidebar without Better Sidebar. It shows
 * the memory the current conversation can see, and how that memory is used:
 *
 * - Notes: this session's notes and the global notes, each a card with its
 *   id, title, tags, who changed it last, and when. A card opens in place to
 *   the full text, with Edit, Move, and Delete. New adds a note by hand.
 * - Activity: what happened to memory in this conversation — every note the
 *   agent or the person saved, edited, moved, deleted, or read — newest first.
 * - Agent view: the exact memory index the agent receives, its size against
 *   the budget, where the files live, and how the four tools work.
 *
 * Data comes from the Host routes `api/session-memory/*`, polled while the
 * tab is visible (an unchanged store answers with one fingerprint). Plain
 * React without JSX, so the bundle needs no build step; every colour is a
 * --dsw-* theme token.
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const NS = 'sessionMemory'
    const TAB_ID = 'session-memory:notes'
    const POLL_MS = 2500

    const DICT = {
      en: {
        'title': 'Memory',
        'description': 'Notes the agent keeps for this session and for every session',
        'head.session': '{count} session',
        'head.global': '{count} global',
        'new': 'New note',
        'refresh': 'Refresh',
        'view.notes': 'Notes',
        'view.activity': 'Activity',
        'view.agent': 'Agent view',
        'search': 'Filter notes',
        'search.none': 'No note matches “{query}”.',
        'section.session': 'This session',
        'section.global': 'Global',
        'section.session.hint': 'Only this conversation and its subagents see these.',
        'section.global.hint': 'Every session sees these.',
        'reveal': 'Show the folder',
        'empty.session': 'No session notes yet. The agent saves what this conversation must not lose — goals, decisions, constraints, dead ends.',
        'empty.global': 'No global notes yet. Preferences and facts that hold across sessions land here.',
        'by.agent': 'by agent',
        'by.user': 'by you',
        'edit': 'Edit',
        'delete': 'Delete',
        'delete.confirm': 'Delete {id}? It moves to the trash folder.',
        'cancel': 'Cancel',
        'save': 'Save',
        'saving': 'Saving…',
        'move.toGlobal': 'Make global',
        'move.toSession': 'Keep to this session',
        'copy': 'Copy',
        'copied': 'Copied',
        'editor.new': 'New note',
        'editor.edit': 'Edit {id}',
        'editor.scope': 'Scope',
        'editor.title': 'Title',
        'editor.title.placeholder': 'One line naming the fact',
        'editor.content': 'Note',
        'editor.content.placeholder': 'The fact, decision, or preference — readable without this conversation.',
        'editor.tags': 'Tags',
        'editor.tags.placeholder': 'comma, separated',
        'created': 'Created {when}',
        'updated': 'Updated {when}',
        'from.session': 'from session {id}',
        'time.now': 'just now',
        'time.min': '{count} min ago',
        'time.hour': '{count} h ago',
        'time.day': '{count} d ago',
        'activity.empty': 'Nothing has happened to memory in this conversation yet.',
        'activity.reads': 'Show reads',
        'activity.summary': '{writes} saved · {edits} edited · {moves} moved · {deletes} deleted · {reads} reads',
        'actor.agent': 'Agent',
        'actor.user': 'You',
        'op.write': 'saved',
        'op.edit': 'edited',
        'op.move': 'moved',
        'op.delete': 'deleted',
        'op.read': 'read',
        'op.list': 'listed',
        'op.search': 'searched',
        'op.fields': '({fields})',
        'field.title': 'title',
        'field.content': 'text',
        'field.tags': 'tags',
        'op.movedTo': '{from} → {id}, now {scope}',
        'op.listed': '{scope} memory · {count} notes',
        'op.searched': '“{query}” · {count} found',
        'scope.session': 'session',
        'scope.global': 'global',
        'scope.all': 'all',
        'day.today': 'Today',
        'day.yesterday': 'Yesterday',
        'agent.lead': 'This is what the agent receives about memory. It arrives as a context message — repeated only when a note changes or compaction removes it — so an unchanged memory costs nothing on later turns.',
        'agent.empty': 'Memory is empty, so the agent receives nothing about it. It can still call write_memory.',
        'agent.size': '{chars} of {budget} characters',
        'agent.off': 'The memory index is turned off (promptChars is 0). The agent finds notes with read_memory.',
        'agent.where': 'Where it lives',
        'agent.where.session': 'This session',
        'agent.where.global': 'Global',
        'agent.where.trash': 'Deleted notes',
        'agent.how': 'How the agent manages it',
        'agent.tool.write': 'adds a note to session or global memory; refuses a duplicate title and points out notes that look alike.',
        'agent.tool.edit': 'changes a note in place, appends to it, or moves it between scopes.',
        'agent.tool.read': 'lists, searches, or reads notes in full — the index above shows only the start of long notes.',
        'agent.tool.delete': 'removes stale or merged notes to the trash folder.',
        'agent.limits': 'Limits: {session} session notes, {global} global notes, {content} characters per note.',
        'agent.files': 'Each note is a Markdown file you can open, edit, or back up; changes made there show up here and in the agent’s index.',
        'error.load': 'Memory could not be read: {message}',
        'noSession': 'Open a conversation to see its memory.',
      },
      zh: {
        'title': '记忆',
        'description': 'Agent 为本会话和所有会话保存的笔记',
        'head.session': '会话 {count}',
        'head.global': '全局 {count}',
        'new': '新建笔记',
        'refresh': '刷新',
        'view.notes': '笔记',
        'view.activity': '动态',
        'view.agent': 'Agent 视角',
        'search': '筛选笔记',
        'search.none': '没有笔记匹配“{query}”。',
        'section.session': '本会话',
        'section.global': '全局',
        'section.session.hint': '只有本会话及其子代理能看到。',
        'section.global.hint': '所有会话都能看到。',
        'reveal': '在文件夹中显示',
        'empty.session': '还没有会话笔记。Agent 会把本会话不能丢的东西记在这里——目标、决定、约束、走不通的路。',
        'empty.global': '还没有全局笔记。跨会话成立的偏好和事实会记在这里。',
        'by.agent': 'Agent 修改',
        'by.user': '你修改',
        'edit': '编辑',
        'delete': '删除',
        'delete.confirm': '删除 {id}？它会移到回收文件夹。',
        'cancel': '取消',
        'save': '保存',
        'saving': '保存中…',
        'move.toGlobal': '设为全局',
        'move.toSession': '改为仅本会话',
        'copy': '复制',
        'copied': '已复制',
        'editor.new': '新建笔记',
        'editor.edit': '编辑 {id}',
        'editor.scope': '范围',
        'editor.title': '标题',
        'editor.title.placeholder': '一句话说明这条笔记',
        'editor.content': '内容',
        'editor.content.placeholder': '事实、决定或偏好——不看本会话也能读懂。',
        'editor.tags': '标签',
        'editor.tags.placeholder': '用逗号分隔',
        'created': '创建于 {when}',
        'updated': '更新于 {when}',
        'from.session': '来自会话 {id}',
        'time.now': '刚刚',
        'time.min': '{count} 分钟前',
        'time.hour': '{count} 小时前',
        'time.day': '{count} 天前',
        'activity.empty': '本会话还没有任何记忆操作。',
        'activity.reads': '显示读取',
        'activity.summary': '保存 {writes} · 编辑 {edits} · 移动 {moves} · 删除 {deletes} · 读取 {reads}',
        'actor.agent': 'Agent',
        'actor.user': '你',
        'op.write': '保存了',
        'op.edit': '编辑了',
        'op.move': '移动了',
        'op.delete': '删除了',
        'op.read': '读取了',
        'op.list': '列出了',
        'op.search': '搜索了',
        'op.fields': '（{fields}）',
        'field.title': '标题',
        'field.content': '内容',
        'field.tags': '标签',
        'op.movedTo': '{from} → {id}，现为{scope}',
        'op.listed': '{scope}记忆 · {count} 条',
        'op.searched': '“{query}” · 找到 {count} 条',
        'scope.session': '会话',
        'scope.global': '全局',
        'scope.all': '全部',
        'day.today': '今天',
        'day.yesterday': '昨天',
        'agent.lead': '这是 Agent 收到的记忆内容。它以上下文消息的形式出现——只在笔记变化或被压缩移除时才重新发送——所以记忆不变时，后续轮次不额外消耗。',
        'agent.empty': '记忆为空，Agent 不会收到任何记忆内容；它仍可调用 write_memory。',
        'agent.size': '{chars} / {budget} 字符',
        'agent.off': '记忆索引已关闭（promptChars 为 0），Agent 通过 read_memory 查找笔记。',
        'agent.where': '存放位置',
        'agent.where.session': '本会话',
        'agent.where.global': '全局',
        'agent.where.trash': '已删除',
        'agent.how': 'Agent 如何管理记忆',
        'agent.tool.write': '向会话或全局记忆添加笔记；拒绝重复标题，并提示相似笔记。',
        'agent.tool.edit': '原地修改笔记、追加内容，或在两个范围之间移动。',
        'agent.tool.read': '列出、搜索或完整读取笔记——上面的索引只显示长笔记的开头。',
        'agent.tool.delete': '把过时或已合并的笔记移到回收文件夹。',
        'agent.limits': '上限：会话笔记 {session} 条，全局笔记 {global} 条，每条 {content} 字符。',
        'agent.files': '每条笔记是一个 Markdown 文件，可以直接打开、编辑或备份；在文件里的修改会同步显示在这里和 Agent 的索引中。',
        'error.load': '无法读取记忆：{message}',
        'noSession': '打开一个会话以查看它的记忆。',
      },
    }

    // ---- data -------------------------------------------------------------------

    async function call(route, body) {
      const response = await fetch(`api/session-memory/${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      })
      let parsed
      try { parsed = await response.json() } catch { throw new Error(`HTTP ${response.status}`) }
      if (parsed?.ok !== true) throw new Error(parsed?.error?.message ?? `HTTP ${response.status}`)
      return parsed.value
    }

    /** Poll the memory of one session while the tab is visible and the window in front. */
    function useMemory(sessionId, visible) {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const version = useRef(null)
      const alive = useRef(true)
      const target = useRef(sessionId)
      target.current = sessionId

      const load = useCallback(async ({ force = false } = {}) => {
        const id = target.current
        if (typeof id !== 'string' || id === '') return
        setBusy(true)
        try {
          const value = await call('state', { sessionId: id, since: force ? undefined : version.current ?? undefined })
          if (!alive.current || target.current !== id) return
          setError(null)
          if (value.unchanged === true) return
          version.current = value.version
          setData(value)
        } catch (failure) {
          if (alive.current) setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [])

      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])

      useEffect(() => {
        version.current = null
        setData(null)
        setError(null)
      }, [sessionId])

      useEffect(() => {
        if (!visible || typeof sessionId !== 'string' || sessionId === '') return undefined
        load({ force: true })
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') load()
        }, POLL_MS)
        const onFocus = () => load()
        window.addEventListener('focus', onFocus)
        return () => {
          clearInterval(timer)
          window.removeEventListener('focus', onFocus)
        }
      }, [visible, sessionId, load])

      return { data, error, busy, reload: () => load({ force: true }) }
    }

    function useNow(intervalMs = 30_000) {
      const [now, setNow] = useState(() => Date.now())
      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs)
        return () => clearInterval(timer)
      }, [intervalMs])
      return now
    }

    // ---- words ------------------------------------------------------------------

    function timeOf(iso) {
      const value = Date.parse(iso ?? '')
      return Number.isFinite(value) ? value : 0
    }

    function relativeTime(iso, now, t) {
      const ms = timeOf(iso)
      if (ms <= 0) return ''
      const minutes = Math.floor(Math.max(now - ms, 0) / 60_000)
      if (minutes < 1) return t('time.now')
      if (minutes < 60) return t('time.min', { count: minutes })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('time.hour', { count: hours })
      return t('time.day', { count: Math.floor(hours / 24) })
    }

    function clock(iso) {
      const date = new Date(timeOf(iso))
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    function fullDate(iso) {
      const date = new Date(timeOf(iso))
      return date.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    }

    function dayLabel(iso, now, t) {
      const date = new Date(timeOf(iso))
      const today = new Date(now)
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
      const ms = date.getTime()
      if (ms >= start) return t('day.today')
      if (ms >= start - 86_400_000) return t('day.yesterday')
      return date.toLocaleDateString([], { month: 'short', day: 'numeric', weekday: 'short' })
    }

    function shortSession(id) {
      const text = String(id ?? '').replace(/^session-/u, '')
      return text.length > 8 ? text.slice(0, 8) : text
    }

    function matches(note, query) {
      const needle = query.trim().toLowerCase()
      if (needle === '') return true
      return `${note.id}\n${note.title}\n${note.content}\n${(note.tags ?? []).join(' ')}`.toLowerCase().includes(needle)
    }

    /** A note body as one line of plain text, for the closed card. */
    function plain(text) {
      return String(text ?? '')
        .replace(/```[a-z]*\n?/giu, '')
        .replace(/^\s*(?:[-*•]|\d+[.)]|#+)\s+/gmu, '')
        .replace(/\*\*([^*\n]+)\*\*/gu, '$1')
        .replace(/`([^`\n]+)`/gu, '$1')
        .replace(/\s+/gu, ' ')
        .trim()
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    // ---- a note body: paragraphs, bullet lists, `code`, and **bold** -------------------

    function inline(text, keyBase) {
      const parts = []
      const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/gu
      let last = 0
      let index = 0
      for (const match of text.matchAll(pattern)) {
        if (match.index > last) parts.push(text.slice(last, match.index))
        const token = match[0]
        parts.push(token.startsWith('`')
          ? h('code', { key: `${keyBase}-${index}` }, token.slice(1, -1))
          : h('strong', { key: `${keyBase}-${index}` }, token.slice(2, -2)))
        last = match.index + token.length
        index += 1
      }
      if (last < text.length) parts.push(text.slice(last))
      return parts
    }

    function NoteBody({ text }) {
      const blocks = []
      const lines = String(text ?? '').split('\n')
      let list = null
      let paragraph = []
      let fence = null
      const flushParagraph = () => {
        if (paragraph.length > 0) blocks.push(h('p', { key: `p${blocks.length}` }, inline(paragraph.join('\n'), `p${blocks.length}`)))
        paragraph = []
      }
      const flushList = () => {
        if (list !== null) blocks.push(h('ul', { key: `l${blocks.length}` }, list.map((item, index) => h('li', { key: index }, inline(item, `l${blocks.length}-${index}`)))))
        list = null
      }
      for (const line of lines) {
        if (fence !== null) {
          if (/^\s*```/u.test(line)) {
            blocks.push(h('pre', { key: `c${blocks.length}` }, fence.join('\n')))
            fence = null
          } else fence.push(line)
          continue
        }
        if (/^\s*```/u.test(line)) { flushParagraph(); flushList(); fence = []; continue }
        const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/u.exec(line)
        if (bullet !== null) { flushParagraph(); (list ??= []).push(bullet[1]); continue }
        if (line.trim() === '') { flushParagraph(); flushList(); continue }
        flushList()
        paragraph.push(line.replace(/^#+\s*/u, ''))
      }
      if (fence !== null) blocks.push(h('pre', { key: `c${blocks.length}` }, fence.join('\n')))
      flushParagraph()
      flushList()
      return h('div', { className: 'dsm-body-text' }, blocks)
    }

    // ---- icons ------------------------------------------------------------------

    function Icon({ size = 14, d, children, className, ...rest }) {
      return h('svg', { className: `dsm-icon${className ? ` ${className}` : ''}`, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...rest },
        d ? h('path', { d }) : null, children)
    }
    const PlusIcon = () => h(Icon, { size: 15, d: 'M12 5v14M5 12h14' })
    const RefreshIcon = () => h(Icon, { size: 14, d: 'M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4' })
    const FolderIcon = () => h(Icon, { size: 13, d: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z' })
    const SearchIcon = () => h(Icon, { size: 13 }, h('circle', { cx: 11, cy: 11, r: 6.5 }), h('path', { d: 'm16 16 4 4' }))
    const EditIcon = () => h(Icon, { size: 13, d: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' })
    const TrashIcon = () => h(Icon, { size: 13, d: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3' })
    const GlobeIcon = ({ size = 13 }) => h(Icon, { size }, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5S14.5 18.1 12 20.5M12 3.5C9.5 5.9 8.4 8.7 8.4 12s1.1 6.1 3.6 8.5' }))
    const ChatIcon = ({ size = 13 }) => h(Icon, { size, d: 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z' })
    const CopyIcon = () => h(Icon, { size: 12 }, h('rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }), h('path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' }))
    const ChevronIcon = ({ open }) => h(Icon, { size: 12, d: open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6' })

    const OP_ICON = {
      write: 'M12 5v14M5 12h14',
      edit: 'M4 20h4L19 9l-4-4L4 16z',
      move: 'M5 12h13m-5-5 5 5-5 5',
      delete: 'M5 7h14M9 7V4h6v3M7 7l1 12h8l1-12',
      read: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
      list: 'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01',
    }

    function TabGlyph(size) {
      const s = typeof size === 'number' ? size : 16
      return h('span', { className: 'dsm-tab-glyph' },
        h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('path', { d: 'M7 3.5h8.5L20 8v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z' }),
          h('path', { d: 'M15 3.5V8.5h5' }),
          h('path', { d: 'M9 12.5h7M9 16h4.5' })))
    }

    // ---- pieces -------------------------------------------------------------------

    function ScopeMark({ scope, t }) {
      return h('span', { className: 'dsm-scope', 'data-scope': scope },
        scope === 'global' ? h(GlobeIcon, { size: 11 }) : h(ChatIcon, { size: 11 }),
        t(`scope.${scope}`))
    }

    function Editor({ initial, t, limits, onSave, onCancel }) {
      const [scope, setScope] = useState(initial.scope)
      const [title, setTitle] = useState(initial.title ?? '')
      const [content, setContent] = useState(initial.content ?? '')
      const [tags, setTags] = useState((initial.tags ?? []).join(', '))
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState(null)
      const titleRef = useRef(null)
      const areaRef = useRef(null)
      useEffect(() => { titleRef.current?.focus() }, [])
      useEffect(() => {
        const area = areaRef.current
        if (area === null) return
        area.style.height = 'auto'
        area.style.height = `${Math.min(Math.max(area.scrollHeight, 84), 320)}px`
      }, [content])
      const maxTitle = limits?.maxTitleChars ?? 120
      const maxContent = limits?.maxContentChars ?? 4000
      const ready = title.trim() !== '' && content.trim() !== '' && title.length <= maxTitle && content.length <= maxContent && !saving
      const submit = async () => {
        if (!ready) return
        setSaving(true)
        setError(null)
        try {
          await onSave({ id: initial.id, scope, title: title.trim(), content, tags: tags.split(',').map(item => item.trim()).filter(Boolean) })
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          setSaving(false)
        }
      }
      const onKeyDown = event => {
        if (event.key === 'Escape') { event.preventDefault(); onCancel() }
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit() }
      }
      return h('form', { className: 'dsm-editor', 'data-scope': scope, onKeyDown, onSubmit: event => { event.preventDefault(); submit() } },
        h('div', { className: 'dsm-editor-head' },
          h('span', { className: 'dsm-editor-title' }, initial.id ? t('editor.edit', { id: initial.id }) : t('editor.new')),
          h('div', { className: 'dsm-segment', role: 'group', 'aria-label': t('editor.scope') },
            ['session', 'global'].map(value => h('button', {
              key: value, type: 'button', 'aria-pressed': scope === value ? 'true' : 'false', onClick: () => setScope(value),
            }, value === 'global' ? h(GlobeIcon, { size: 11 }) : h(ChatIcon, { size: 11 }), t(`scope.${value}`))))),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.title'),
            h('span', { className: 'dsm-counter', 'data-over': title.length > maxTitle ? 'true' : undefined }, `${title.length}/${maxTitle}`)),
          h('input', { ref: titleRef, className: 'dsm-input', value: title, placeholder: t('editor.title.placeholder'), onChange: event => setTitle(event.target.value.replace(/\n/gu, ' ')) })),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.content'),
            h('span', { className: 'dsm-counter', 'data-over': content.length > maxContent ? 'true' : undefined }, `${content.length}/${maxContent}`)),
          h('textarea', { ref: areaRef, className: 'dsm-input dsm-area', value: content, placeholder: t('editor.content.placeholder'), onChange: event => setContent(event.target.value) })),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.tags')),
          h('input', { className: 'dsm-input', value: tags, placeholder: t('editor.tags.placeholder'), onChange: event => setTags(event.target.value) })),
        error === null ? null : h('p', { className: 'dsm-error' }, error),
        h('div', { className: 'dsm-editor-actions' },
          h('span', { className: 'dsm-hint' }, '⌘↵'),
          h('button', { type: 'button', className: 'dsm-button', onClick: onCancel }, t('cancel')),
          h('button', { type: 'submit', className: 'dsm-button dsm-primary', disabled: !ready }, saving ? t('saving') : t('save'))))
    }

    function NoteCard({ note, open, onToggle, now, t, actions }) {
      const [confirming, setConfirming] = useState(false)
      const [working, setWorking] = useState(false)
      const [error, setError] = useState(null)
      useEffect(() => { if (!open) { setConfirming(false); setError(null) } }, [open])
      const act = async task => {
        setWorking(true)
        setError(null)
        try { await task() } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally { setWorking(false) }
      }
      const preview = plain(note.content)
      const by = note.updatedBy === 'user' ? t('by.user') : t('by.agent')
      return h('li', { className: 'dsm-card', 'data-note-id': note.id, 'data-scope': note.scope, 'data-open': open ? 'true' : undefined, 'data-by': note.updatedBy },
        h('button', { type: 'button', className: 'dsm-card-main', 'aria-expanded': open ? 'true' : 'false', onClick: onToggle },
          h('span', { className: 'dsm-card-top' },
            h('span', { className: 'dsm-id' }, note.id),
            h('span', { className: 'dsm-card-title' }, note.title),
            h('span', { className: 'dsm-when', title: fullDate(note.updated) }, relativeTime(note.updated, now, t))),
          open ? null : h('span', { className: 'dsm-preview' }, preview),
          open || (note.tags ?? []).length === 0 && note.updatedBy !== 'user' ? null : h('span', { className: 'dsm-card-foot' },
            (note.tags ?? []).map(tag => h('span', { key: tag, className: 'dsm-tag' }, `#${tag}`)),
            note.updatedBy === 'user' ? h('span', { className: 'dsm-by' }, by) : null)),
        open ? h('div', { className: 'dsm-card-open' },
          h(NoteBody, { text: note.content }),
          (note.tags ?? []).length === 0 ? null : h('div', { className: 'dsm-card-tags' }, note.tags.map(tag => h('span', { key: tag, className: 'dsm-tag' }, `#${tag}`))),
          h('div', { className: 'dsm-meta' },
            h('span', null, t('updated', { when: fullDate(note.updated) }), ' · ', by),
            note.created !== note.updated ? h('span', null, t('created', { when: fullDate(note.created) })) : null,
            note.scope === 'global' && note.session ? h('span', null, t('from.session', { id: shortSession(note.session) })) : null),
          error === null ? null : h('p', { className: 'dsm-error' }, error),
          confirming
            ? h('div', { className: 'dsm-confirm' },
              h('span', null, t('delete.confirm', { id: note.id })),
              h('span', { className: 'dsm-confirm-actions' },
                h('button', { type: 'button', className: 'dsm-button', onClick: () => setConfirming(false) }, t('cancel')),
                h('button', { type: 'button', className: 'dsm-button dsm-danger', disabled: working, onClick: () => act(() => actions.remove(note)) }, t('delete'))))
            : h('div', { className: 'dsm-actions' },
              h('button', { type: 'button', className: 'dsm-action', onClick: () => actions.edit(note) }, h(EditIcon), t('edit')),
              h('button', { type: 'button', className: 'dsm-action', disabled: working, onClick: () => act(() => actions.move(note, note.scope === 'global' ? 'session' : 'global')) },
                note.scope === 'global' ? h(ChatIcon) : h(GlobeIcon), note.scope === 'global' ? t('move.toSession') : t('move.toGlobal')),
              h('button', { type: 'button', className: 'dsm-action dsm-action-danger', onClick: () => setConfirming(true) }, h(TrashIcon), t('delete')))) : null)
    }

    function Section({ scope, notes, total, capacity, t, children, onReveal }) {
      return h('section', { className: 'dsm-section', 'data-scope': scope },
        h('header', { className: 'dsm-section-head' },
          h('span', { className: 'dsm-section-mark' }, scope === 'global' ? h(GlobeIcon) : h(ChatIcon)),
          h('span', { className: 'dsm-section-title' }, t(`section.${scope}`)),
          h('span', { className: 'dsm-section-count', title: t(`section.${scope}.hint`) }, `${total}/${capacity}`),
          h('button', { type: 'button', className: 'dsm-icon-button dsm-small', title: t('reveal'), 'aria-label': t('reveal'), onClick: onReveal }, h(FolderIcon))),
        h('div', { className: 'dsm-meter', 'aria-hidden': true }, h('span', { style: { width: `${Math.min(100, (total / Math.max(capacity, 1)) * 100)}%` } })),
        children)
    }

    function NotesView({ data, query, setQuery, openId, setOpenId, editor, setEditor, now, t, actions, onReveal }) {
      const filtered = useMemo(() => ({
        session: data.session.filter(note => matches(note, query)),
        global: data.global.filter(note => matches(note, query)),
      }), [data, query])
      const total = data.session.length + data.global.length
      const renderList = scope => {
        const notes = filtered[scope]
        const items = notes.map(note => editor?.id === note.id
          ? h('li', { key: note.id, className: 'dsm-editor-slot' }, h(Editor, { initial: note, t, limits: data.limits, onSave: actions.save, onCancel: () => setEditor(null) }))
          : h(NoteCard, { key: note.id, note, now, t, actions, open: openId === note.id, onToggle: () => setOpenId(openId === note.id ? null : note.id) }))
        if (data[scope].length === 0) return h('p', { className: 'dsm-empty-line' }, t(`empty.${scope}`))
        if (notes.length === 0) return null
        return h('ul', { className: 'dsm-list' }, items)
      }
      const nothing = query.trim() !== '' && filtered.session.length === 0 && filtered.global.length === 0
      return h('div', { className: 'dsm-notes' },
        total > 4 || query !== '' ? h('label', { className: 'dsm-search' },
          h(SearchIcon),
          h('input', { value: query, placeholder: t('search'), 'aria-label': t('search'), onChange: event => setQuery(event.target.value), onKeyDown: event => { if (event.key === 'Escape') setQuery('') } })) : null,
        editor !== null && editor.id === undefined
          ? h('div', { className: 'dsm-new' }, h(Editor, { initial: editor, t, limits: data.limits, onSave: actions.save, onCancel: () => setEditor(null) }))
          : null,
        nothing ? h('p', { className: 'dsm-empty-line' }, t('search.none', { query })) : null,
        h(Section, { scope: 'session', notes: filtered.session, total: data.session.length, capacity: data.limits.maxSessionNotes, t, onReveal: () => onReveal('session') }, renderList('session')),
        h(Section, { scope: 'global', notes: filtered.global, total: data.global.length, capacity: data.limits.maxGlobalNotes, t, onReveal: () => onReveal('global') }, renderList('global')))
    }

    function activityText(entry, t) {
      if (entry.op === 'list') {
        return entry.query
          ? t('op.searched', { query: entry.query, count: entry.count ?? 0 })
          : t('op.listed', { scope: t(`scope.${entry.scope ?? 'all'}`), count: entry.count ?? 0 })
      }
      if (entry.op === 'read') return (entry.ids ?? []).join(', ')
      if (entry.op === 'move') return t('op.movedTo', { from: entry.from ?? '?', id: entry.id ?? '?', scope: t(`scope.${entry.scope ?? 'global'}`) })
      return null
    }

    function ActivityView({ data, now, t, onPick }) {
      const [showReads, setShowReads] = useState(false)
      const entries = data.activity ?? []
      const counts = useMemo(() => {
        const result = { writes: 0, edits: 0, moves: 0, deletes: 0, reads: 0 }
        for (const entry of entries) {
          if (entry.op === 'write') result.writes += 1
          else if (entry.op === 'edit') result.edits += 1
          else if (entry.op === 'move') result.moves += 1
          else if (entry.op === 'delete') result.deletes += 1
          else result.reads += 1
        }
        return result
      }, [entries])
      const shown = entries.filter(entry => showReads || (entry.op !== 'read' && entry.op !== 'list'))
      const known = new Set([...data.session, ...data.global].map(note => note.id))
      const groups = []
      for (const entry of shown) {
        const day = dayLabel(entry.at, now, t)
        if (groups.length === 0 || groups[groups.length - 1].day !== day) groups.push({ day, items: [] })
        groups[groups.length - 1].items.push(entry)
      }
      return h('div', { className: 'dsm-activity' },
        h('div', { className: 'dsm-activity-bar' },
          h('span', { className: 'dsm-activity-summary' }, t('activity.summary', counts)),
          h('label', { className: 'dsm-check' },
            h('input', { type: 'checkbox', checked: showReads, onChange: event => setShowReads(event.target.checked) }),
            t('activity.reads'))),
        shown.length === 0
          ? h('p', { className: 'dsm-empty-line' }, t('activity.empty'))
          : groups.map(group => h('section', { key: group.day, className: 'dsm-day' },
            h('h3', null, group.day),
            h('ol', { className: 'dsm-timeline' }, group.items.map((entry, index) => {
              const op = entry.op === 'list' && entry.query ? 'search' : entry.op
              const detail = activityText(entry, t)
              const live = typeof entry.id === 'string' && known.has(entry.id) && entry.op !== 'delete'
              return h('li', { key: `${entry.at}-${index}`, 'data-op': entry.op, 'data-actor': entry.actor },
                h('span', { className: 'dsm-tl-icon' }, h(Icon, { size: 11, d: OP_ICON[entry.op] ?? OP_ICON.list })),
                h('div', { className: 'dsm-tl-main' },
                  h('div', { className: 'dsm-tl-line' },
                    h('span', { className: 'dsm-tl-actor' }, t(`actor.${entry.actor === 'user' ? 'user' : 'agent'}`)),
                    h('span', { className: 'dsm-tl-op' }, t(`op.${op}`)),
                    entry.op === 'write' || entry.op === 'edit' || entry.op === 'delete'
                      ? h('button', { type: 'button', className: 'dsm-tl-note', disabled: !live, onClick: () => live && onPick(entry.id) },
                        h('span', { className: 'dsm-id', 'data-scope': entry.scope }, entry.id), entry.title ?? '')
                      : null,
                    entry.op === 'edit' && Array.isArray(entry.fields) && entry.fields.length > 0 ? h('span', { className: 'dsm-tl-fields' }, t('op.fields', { fields: entry.fields.map(field => t(`field.${field}`)).join(', ') })) : null,
                    h('span', { className: 'dsm-tl-time', title: fullDate(entry.at) }, clock(entry.at))),
                  detail === null ? null : h('div', { className: 'dsm-tl-detail' }, detail)))
            })))))
    }

    function PathRow({ label, path, t, onReveal }) {
      const [copied, setCopied] = useState(false)
      return h('div', { className: 'dsm-path' },
        h('span', { className: 'dsm-path-label' }, label),
        h('code', { className: 'dsm-path-value', title: path }, path),
        h('button', { type: 'button', className: 'dsm-icon-button dsm-small', title: copied ? t('copied') : t('copy'), 'aria-label': t('copy'),
          onClick: async () => { if (await copyText(path)) { setCopied(true); setTimeout(() => setCopied(false), 1200) } } }, h(CopyIcon)),
        onReveal ? h('button', { type: 'button', className: 'dsm-icon-button dsm-small', title: t('reveal'), 'aria-label': t('reveal'), onClick: onReveal }, h(FolderIcon)) : null)
    }

    function AgentView({ data, t, onReveal }) {
      const [copied, setCopied] = useState(false)
      const budget = data.limits.promptChars
      const chars = data.prompt.chars
      const ratio = budget > 0 ? Math.min(1, chars / budget) : 0
      const tools = ['write', 'edit', 'read', 'delete']
      return h('div', { className: 'dsm-agent' },
        h('p', { className: 'dsm-lead' }, budget === 0 ? t('agent.off') : chars === 0 ? t('agent.empty') : t('agent.lead')),
        chars === 0 ? null : h('div', { className: 'dsm-prompt' },
          h('div', { className: 'dsm-prompt-head' },
            h('span', { className: 'dsm-prompt-size' }, t('agent.size', { chars: chars.toLocaleString(), budget: budget.toLocaleString() })),
            h('button', { type: 'button', className: 'dsm-icon-button dsm-small', title: copied ? t('copied') : t('copy'), 'aria-label': t('copy'),
              onClick: async () => { if (await copyText(data.prompt.text)) { setCopied(true); setTimeout(() => setCopied(false), 1200) } } }, h(CopyIcon))),
          h('div', { className: 'dsm-meter dsm-meter-wide', 'data-high': ratio > 0.9 ? 'true' : undefined }, h('span', { style: { width: `${ratio * 100}%` } })),
          h('pre', { className: 'dsm-prompt-text' }, data.prompt.text)),
        h('h3', { className: 'dsm-h' }, t('agent.how')),
        h('ul', { className: 'dsm-tools' }, tools.map(name => h('li', { key: name },
          h('code', null, `${name}_memory`), h('span', null, t(`agent.tool.${name}`))))),
        h('p', { className: 'dsm-faint' }, t('agent.limits', { session: data.limits.maxSessionNotes, global: data.limits.maxGlobalNotes, content: data.limits.maxContentChars.toLocaleString() })),
        h('h3', { className: 'dsm-h' }, t('agent.where')),
        h(PathRow, { label: t('agent.where.session'), path: data.paths.session, t, onReveal: () => onReveal('session') }),
        h(PathRow, { label: t('agent.where.global'), path: data.paths.global, t, onReveal: () => onReveal('global') }),
        h(PathRow, { label: t('agent.where.trash'), path: data.paths.trash, t }),
        h('p', { className: 'dsm-faint' }, t('agent.files')))
    }

    // ---- the tab ------------------------------------------------------------------

    function makeTab(t) {
      return function MemoryTab({ sessionId, visible }) {
        const memory = useMemory(sessionId, visible !== false)
        const now = useNow()
        const [view, setView] = useState('notes')
        const [query, setQuery] = useState('')
        const [openId, setOpenId] = useState(null)
        const [editor, setEditor] = useState(null)
        const [spinning, setSpinning] = useState(false)
        const [actionError, setActionError] = useState(null)
        const bodyRef = useRef(null)

        useEffect(() => { setOpenId(null); setEditor(null); setQuery('') }, [sessionId])

        const run = useCallback(async (route, body) => {
          const value = await call(route, { sessionId, ...body })
          await memory.reload()
          return value
        }, [sessionId, memory])

        const actions = useMemo(() => ({
          save: async draft => {
            const value = await run('save', draft)
            setEditor(null)
            setOpenId(value?.id ?? null)
          },
          move: async (note, scope) => {
            const value = await run('move', { id: note.id, scope })
            setOpenId(value?.id ?? null)
          },
          remove: async note => {
            await run('delete', { id: note.id })
            setOpenId(null)
          },
          edit: note => { setEditor({ ...note }); setOpenId(null) },
        }), [run])

        const reveal = useCallback(which => {
          call('reveal', { sessionId, which }).catch(failure => setActionError(failure instanceof Error ? failure.message : String(failure)))
        }, [sessionId])

        const pick = useCallback(id => {
          setView('notes')
          setQuery('')
          setOpenId(id)
          setTimeout(() => {
            bodyRef.current?.querySelector?.(`[data-note-id="${id}"]`)?.scrollIntoView?.({ block: 'nearest' })
          }, 30)
        }, [])

        if (typeof sessionId !== 'string' || sessionId === '') {
          return h('div', { className: 'dsm-root' }, h('div', { className: 'dsm-empty' }, TabGlyph(28), h('p', null, t('noSession'))))
        }
        const data = memory.data
        const refresh = () => {
          setSpinning(true)
          memory.reload().finally(() => setTimeout(() => setSpinning(false), 400))
        }
        return h('div', { className: 'dsm-root' },
          h('div', { className: 'dsm-header' },
            h('span', { className: 'dsm-heading' },
              h('span', { className: 'dsm-title' }, t('title')),
              data === null ? null : h('span', { className: 'dsm-counts' },
                h('span', { 'data-scope': 'session' }, t('head.session', { count: data.session.length })),
                h('span', { className: 'dsm-dot-sep' }, '·'),
                h('span', { 'data-scope': 'global' }, t('head.global', { count: data.global.length })))),
            h('button', { type: 'button', className: 'dsm-icon-button', title: t('new'), 'aria-label': t('new'), disabled: data === null,
              onClick: () => { setView('notes'); setQuery(''); setOpenId(null); setEditor({ scope: 'session', title: '', content: '', tags: [] }) } }, h(PlusIcon)),
            h('button', { type: 'button', className: 'dsm-icon-button', title: t('refresh'), 'aria-label': t('refresh'), 'data-spin': spinning ? 'true' : undefined, onClick: refresh }, h(RefreshIcon))),
          h('div', { className: 'dsm-tabs', role: 'tablist' },
            ['notes', 'activity', 'agent'].map(key => h('button', {
              key, type: 'button', role: 'tab', 'aria-selected': view === key ? 'true' : 'false', onClick: () => setView(key),
            }, t(`view.${key}`), key === 'activity' && data !== null && (data.activity ?? []).some(entry => entry.op !== 'read' && entry.op !== 'list')
              ? h('span', { className: 'dsm-tab-count' }, (data.activity ?? []).filter(entry => entry.op !== 'read' && entry.op !== 'list').length) : null))),
          memory.error === null && actionError === null ? null : h('div', { className: 'dsm-banner', 'data-tone': 'error' },
            h('span', null, t('error.load', { message: actionError ?? memory.error })),
            actionError === null ? null : h('button', { type: 'button', className: 'dsm-link', onClick: () => setActionError(null) }, '×')),
          h('div', { className: 'dsm-body', ref: bodyRef },
            data === null
              ? (memory.error === null ? h('div', { className: 'dsm-skeleton' }, [0, 1, 2].map(index => h('span', { key: index }))) : null)
              : view === 'notes'
                ? h(NotesView, { data, query, setQuery, openId, setOpenId, editor, setEditor, now, t, actions, onReveal: reveal })
                : view === 'activity'
                  ? h(ActivityView, { data, now, t, onPick: pick })
                  : h(AgentView, { data, t, onReveal: reveal })))
      }
    }

    // ---- styles -----------------------------------------------------------------

    const CSS = `
.dsm-root{--dsm-font-small:400 12px/17px system-ui;--dsm-font-body:400 13px/19px system-ui;--dsm-font-strong:600 13px/19px system-ui;--dsm-session:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#3b82f6));--dsm-global:var(--dsw-alias-state-done-primary,var(--dsw-alias-button-info-fill,#7c5cff));--dsm-danger:var(--dsw-alias-state-error-primary,#d33);--dsm-ok:var(--dsw-alias-state-success-primary,#1f9d55);--dsm-l1:var(--dsw-alias-border-l1,rgba(127,127,127,.12));--dsm-l2:var(--dsw-alias-border-l2,rgba(127,127,127,.2));--dsm-layer:var(--dsw-alias-bg-layer-1,#fff);flex:1;min-width:0;min-height:0;height:100%;display:flex;flex-direction:column;overflow:hidden;color:var(--dsw-alias-label-primary,inherit);font:var(--dsm-font-body,400 13px/19px system-ui);-webkit-font-smoothing:antialiased}
.dsm-root *,.dsm-root *::before,.dsm-root *::after{box-sizing:border-box}
.dsm-root button,.dsm-root input,.dsm-root textarea{font:inherit;color:inherit}
.dsm-root :focus-visible{outline:2px solid var(--dsw-alias-interactive-bg-hover-accent,var(--dsm-session));outline-offset:-1px}
.dsm-icon{flex:none;display:block}
.dsm-tab-glyph{display:inline-flex;color:var(--dsw-alias-brand-primary,var(--dsw-alias-label-primary))}
.dsm-faint{margin:6px 0 0;color:var(--dsw-alias-label-tertiary,inherit);font:var(--dsm-font-small,400 12px/17px system-ui)}

.dsm-header{flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 6px 0 12px;border-bottom:1px solid var(--dsm-l1)}
.dsm-heading{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;overflow:hidden;white-space:nowrap}
.dsm-title{flex:none;font:var(--dsm-font-strong,600 13px/19px system-ui)}
.dsm-counts{min-width:0;display:inline-flex;gap:5px;overflow:hidden;text-overflow:ellipsis;font:var(--dsm-font-small,400 12px/17px system-ui);color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-counts [data-scope="session"]{color:color-mix(in srgb,var(--dsm-session) 85%,var(--dsw-alias-label-secondary,#666))}
.dsm-counts [data-scope="global"]{color:color-mix(in srgb,var(--dsm-global) 85%,var(--dsw-alias-label-secondary,#666))}
.dsm-icon-button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,inherit);cursor:pointer}
.dsm-icon-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));color:var(--dsw-alias-label-primary,inherit)}
.dsm-icon-button:disabled{opacity:.4;cursor:default}
.dsm-icon-button.dsm-small{width:22px;height:22px;border-radius:5px}
.dsm-icon-button[data-spin="true"] svg{animation:dsm-spin .8s linear infinite}

.dsm-tabs{flex:none;display:flex;gap:2px;padding:6px 10px 0;border-bottom:1px solid var(--dsm-l1)}
.dsm-tabs button{position:relative;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,inherit);cursor:pointer;font:var(--dsm-font-small,400 12px/17px system-ui);font-weight:500}
.dsm-tabs button:hover{color:var(--dsw-alias-label-primary,inherit)}
.dsm-tabs button[aria-selected="true"]{color:var(--dsw-alias-label-primary,inherit)}
.dsm-tabs button[aria-selected="true"]::after{content:'';position:absolute;left:6px;right:6px;bottom:-1px;height:2px;border-radius:2px;background:var(--dsw-alias-label-primary,currentColor)}
.dsm-tab-count{min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));font-size:11px;line-height:16px;text-align:center;font-variant-numeric:tabular-nums}

.dsm-banner{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 10px 0;padding:6px 8px;border-radius:6px;color:var(--dsm-danger);background:color-mix(in srgb,var(--dsm-danger) 8%,transparent);font:var(--dsm-font-small,400 12px/17px system-ui)}
.dsm-link{padding:0 4px;border:0;background:transparent;cursor:pointer}
.dsm-body{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:10px 10px 40px;scrollbar-width:thin}

.dsm-skeleton{display:flex;flex-direction:column;gap:8px}
.dsm-skeleton span{height:58px;border-radius:8px;background:linear-gradient(90deg,var(--dsm-l1),var(--dsm-l2),var(--dsm-l1));background-size:200% 100%;animation:dsm-shimmer 1.2s ease-in-out infinite}
.dsm-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:28px;text-align:center;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-empty p{margin:0}
.dsm-empty-line{margin:2px 0 4px;padding:10px 12px;border:1px dashed var(--dsm-l2);border-radius:8px;color:var(--dsw-alias-label-tertiary,inherit);font:var(--dsm-font-small,400 12px/17px system-ui)}

.dsm-search{display:flex;align-items:center;gap:6px;height:28px;margin-bottom:10px;padding:0 8px;border:1px solid var(--dsm-l2);border-radius:6px;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-search:focus-within{border-color:color-mix(in srgb,var(--dsm-session) 50%,var(--dsm-l2))}
.dsm-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary,inherit)}

.dsm-section+.dsm-section{margin-top:18px}
.dsm-section-head{display:flex;align-items:center;gap:6px;height:22px}
.dsm-section-mark{display:inline-flex;color:var(--dsm-tone)}
.dsm-section[data-scope="session"]{--dsm-tone:var(--dsm-session)}
.dsm-section[data-scope="global"]{--dsm-tone:var(--dsm-global)}
.dsm-section-title{font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:16px;letter-spacing:.12em;text-transform:uppercase;color:var(--dsw-alias-label-secondary,inherit)}
.dsm-section-count{margin-left:auto;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,inherit);cursor:help}
.dsm-meter{height:2px;margin:3px 0 8px;border-radius:2px;background:var(--dsm-l1);overflow:hidden}
.dsm-meter span{display:block;height:100%;border-radius:2px;background:color-mix(in srgb,var(--dsm-tone,var(--dsm-session)) 70%,transparent);transition:width .3s ease}
.dsm-meter-wide{height:4px;margin:6px 0 8px}
.dsm-meter[data-high="true"] span{background:var(--dsw-alias-state-warn-primary,#d99a06)}

.dsm-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.dsm-card{--dsm-tone:var(--dsm-session);position:relative;border:1px solid var(--dsm-l2);border-radius:8px;background:var(--dsm-layer);overflow:hidden;transition:border-color .15s ease,box-shadow .15s ease;animation:dsm-in .22s cubic-bezier(.2,.9,.25,1.04) backwards}
.dsm-card[data-scope="global"]{--dsm-tone:var(--dsm-global)}
.dsm-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:color-mix(in srgb,var(--dsm-tone) 70%,transparent)}
.dsm-card:hover{border-color:color-mix(in srgb,var(--dsm-tone) 40%,var(--dsm-l2))}
.dsm-card[data-open="true"]{border-color:color-mix(in srgb,var(--dsm-tone) 50%,var(--dsm-l2));box-shadow:0 0 0 2px color-mix(in srgb,var(--dsm-tone) 14%,transparent)}
.dsm-card-main{display:flex;flex-direction:column;gap:3px;width:100%;padding:8px 10px 8px 13px;border:0;background:transparent;text-align:left;cursor:pointer}
.dsm-card-top{display:flex;align-items:baseline;gap:7px;min-width:0}
.dsm-id{flex:none;display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;background:color-mix(in srgb,var(--dsm-tone,var(--dsm-session)) 12%,transparent);color:color-mix(in srgb,var(--dsm-tone,var(--dsm-session)) 88%,var(--dsw-alias-label-primary,#000));font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:16px;font-weight:600}
.dsm-id[data-scope="global"]{--dsm-tone:var(--dsm-global)}
.dsm-id[data-scope="session"]{--dsm-tone:var(--dsm-session)}
.dsm-card-title{flex:1;min-width:0;font:var(--dsm-font-strong,600 13px/19px system-ui);overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.dsm-card[data-open="true"] .dsm-card-title{-webkit-line-clamp:unset;display:block}
.dsm-when{flex:none;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,inherit);white-space:nowrap}
.dsm-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,inherit);font:var(--dsm-font-small,400 12px/17px system-ui)}
.dsm-card-foot,.dsm-card-tags{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:2px}
.dsm-tag{display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:4px;border:1px solid var(--dsm-l2);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,inherit)}
.dsm-by{margin-left:auto;font-size:11px;color:var(--dsw-alias-state-warn-label,var(--dsw-alias-label-tertiary,inherit))}
.dsm-card-open{padding:0 10px 10px 13px}
.dsm-body-text{color:var(--dsw-alias-label-primary,inherit);overflow-wrap:anywhere;font:var(--dsm-font-body,400 13px/19px system-ui)}
.dsm-body-text p{margin:0 0 6px;white-space:pre-wrap}
.dsm-body-text ul{margin:0 0 6px;padding-left:16px}
.dsm-body-text li{margin:1px 0}
.dsm-body-text code{padding:0 4px;border-radius:4px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:12px}
.dsm-body-text pre{margin:0 0 6px;padding:8px;border-radius:6px;background:var(--dsw-alias-bg-base,rgba(127,127,127,.06));border:1px solid var(--dsm-l1);font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:12px;line-height:17px;white-space:pre-wrap}
.dsm-meta{display:flex;flex-direction:column;gap:1px;margin-top:6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-actions{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;padding-top:8px;border-top:1px solid var(--dsm-l1)}
.dsm-action{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border:1px solid var(--dsm-l2);border-radius:6px;background:transparent;cursor:pointer;font:var(--dsm-font-small,400 12px/17px system-ui)}
.dsm-action:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dsm-action-danger{margin-left:auto;color:var(--dsm-danger);border-color:color-mix(in srgb,var(--dsm-danger) 30%,transparent)}
.dsm-confirm{display:flex;flex-direction:column;gap:6px;margin-top:8px;padding:8px;border-radius:6px;background:color-mix(in srgb,var(--dsm-danger) 7%,transparent);color:var(--dsm-danger);font:var(--dsm-font-small,400 12px/17px system-ui)}
.dsm-confirm-actions{display:flex;justify-content:flex-end;gap:6px}
.dsm-error{margin:6px 0 0;color:var(--dsm-danger);font:var(--dsm-font-small,400 12px/17px system-ui);overflow-wrap:anywhere}

.dsm-button{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 10px;border:1px solid var(--dsm-l2);border-radius:6px;background:transparent;cursor:pointer;font:var(--dsm-font-small,400 12px/17px system-ui);font-weight:500}
.dsm-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dsm-button:disabled{opacity:.45;cursor:default}
.dsm-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary,#111));color:var(--dsw-alias-bg-base,#fff)!important}
.dsm-primary:hover:not(:disabled){opacity:.9;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary,#111))}
.dsm-danger{border-color:transparent;background:var(--dsm-danger);color:#fff!important}
.dsm-danger:hover:not(:disabled){opacity:.9;background:var(--dsm-danger)}

.dsm-new{margin-bottom:14px}
.dsm-editor-slot{list-style:none}
.dsm-editor{--dsm-tone:var(--dsm-session);display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid color-mix(in srgb,var(--dsm-tone) 45%,var(--dsm-l2));border-radius:8px;background:var(--dsm-layer);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsm-tone) 10%,transparent);animation:dsm-in .18s ease backwards}
.dsm-editor[data-scope="global"]{--dsm-tone:var(--dsm-global)}
.dsm-editor-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dsm-editor-title{font:var(--dsm-font-strong,600 13px/19px system-ui)}
.dsm-segment{display:inline-flex;gap:1px;padding:1px;border:1px solid var(--dsm-l2);border-radius:6px}
.dsm-segment button{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-tertiary,inherit);cursor:pointer;font:var(--dsm-font-small,400 12px/17px system-ui)}
.dsm-segment button[aria-pressed="true"]{background:color-mix(in srgb,var(--dsm-tone) 14%,transparent);color:color-mix(in srgb,var(--dsm-tone) 85%,var(--dsw-alias-label-primary,#000))}
.dsm-field{display:flex;flex-direction:column;gap:3px}
.dsm-field-label{display:flex;justify-content:space-between;font:var(--dsm-font-small,400 12px/17px system-ui);color:var(--dsw-alias-label-secondary,inherit)}
.dsm-counter{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-counter[data-over="true"]{color:var(--dsm-danger)}
.dsm-input{width:100%;padding:5px 8px;border:1px solid var(--dsm-l2);border-radius:6px;background:var(--dsw-alias-bg-base,transparent);outline:0}
.dsm-input:focus{border-color:color-mix(in srgb,var(--dsm-tone) 55%,var(--dsm-l2))}
.dsm-area{resize:vertical;min-height:84px;line-height:18px}
.dsm-editor-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px}
.dsm-hint{margin-right:auto;font-size:11px;color:var(--dsw-alias-label-tertiary,inherit)}

.dsm-activity-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;font:var(--dsm-font-small,400 12px/17px system-ui);color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-activity-summary{min-width:0}
.dsm-check{flex:none;display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}
.dsm-day+.dsm-day{margin-top:12px}
.dsm-day h3{margin:0 0 6px;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:16px;letter-spacing:.12em;text-transform:uppercase;font-weight:400;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-timeline{list-style:none;margin:0;padding:0}
.dsm-timeline>li{position:relative;display:flex;gap:8px;padding:0 0 10px}
.dsm-timeline>li:not(:last-child)::before{content:'';position:absolute;left:9.5px;top:21px;bottom:0;width:1px;background:var(--dsm-l2)}
.dsm-tl-icon{flex:none;display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;border:1px solid var(--dsm-l2);background:var(--dsm-layer);color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-timeline>li[data-op="write"] .dsm-tl-icon{color:var(--dsm-ok);border-color:color-mix(in srgb,var(--dsm-ok) 40%,transparent)}
.dsm-timeline>li[data-op="edit"] .dsm-tl-icon{color:var(--dsm-session);border-color:color-mix(in srgb,var(--dsm-session) 40%,transparent)}
.dsm-timeline>li[data-op="move"] .dsm-tl-icon{color:var(--dsm-global);border-color:color-mix(in srgb,var(--dsm-global) 40%,transparent)}
.dsm-timeline>li[data-op="delete"] .dsm-tl-icon{color:var(--dsm-danger);border-color:color-mix(in srgb,var(--dsm-danger) 35%,transparent)}
.dsm-tl-main{flex:1;min-width:0;padding-top:1px}
.dsm-tl-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px;font:var(--dsm-font-small,400 12px/18px system-ui)}
.dsm-tl-actor{font-weight:600}
.dsm-timeline>li[data-actor="user"] .dsm-tl-actor{color:var(--dsw-alias-state-warn-label,inherit)}
.dsm-tl-op{color:var(--dsw-alias-label-secondary,inherit)}
.dsm-tl-note{display:inline-flex;align-items:baseline;gap:5px;min-width:0;max-width:100%;padding:0;border:0;background:transparent;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.dsm-tl-note:hover:not(:disabled){text-decoration:underline;text-underline-offset:2px}
.dsm-tl-note:disabled{cursor:default;color:var(--dsw-alias-label-tertiary,inherit);text-decoration:line-through}
.dsm-tl-note .dsm-id{align-self:center}
.dsm-tl-fields{color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-tl-time{margin-left:auto;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-tl-detail{font:var(--dsm-font-small,400 12px/17px system-ui);color:var(--dsw-alias-label-tertiary,inherit);overflow-wrap:anywhere}

.dsm-agent{display:flex;flex-direction:column}
.dsm-lead{margin:0 0 10px;color:var(--dsw-alias-label-secondary,inherit);font:var(--dsm-font-small,400 12px/18px system-ui)}
.dsm-prompt{padding:8px 10px 10px;border:1px solid var(--dsm-l2);border-radius:8px;background:var(--dsm-layer)}
.dsm-prompt-head{display:flex;align-items:center;justify-content:space-between}
.dsm-prompt-size{font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-prompt-text{margin:0;max-height:320px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-secondary,inherit);scrollbar-width:thin}
.dsm-h{margin:16px 0 6px;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:16px;letter-spacing:.12em;text-transform:uppercase;font-weight:400;color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-tools{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.dsm-tools li{display:flex;flex-direction:column;gap:1px;padding:6px 8px;border:1px solid var(--dsm-l1);border-radius:6px;font:var(--dsm-font-small,400 12px/17px system-ui);color:var(--dsw-alias-label-secondary,inherit)}
.dsm-tools code{font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
.dsm-path{display:flex;align-items:center;gap:6px;min-width:0;padding:3px 0}
.dsm-path-label{flex:none;width:76px;font:var(--dsm-font-small,400 12px/17px system-ui);color:var(--dsw-alias-label-tertiary,inherit)}
.dsm-path-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11.5px;color:var(--dsw-alias-label-secondary,inherit)}

@keyframes dsm-spin{to{transform:rotate(360deg)}}
@keyframes dsm-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes dsm-shimmer{0%{background-position:100% 0}100%{background-position:-100% 0}}
@media (prefers-reduced-motion: reduce){
  .dsm-card,.dsm-editor,.dsm-skeleton span,.dsm-icon-button svg{animation:none!important}
}
`

    // ---- registration -----------------------------------------------------------

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'session-memory: dictionaries')
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.sessionMemory = ''
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => { tag.remove() }
        }, 'session-memory: styles')
        const t = ctx.locale.bind(NS)
        const MemoryTab = makeTab(t)
        const descriptor = {
          id: TAB_ID,
          title: () => t('title'),
          description: () => t('description'),
          icon: TabGlyph,
          order: 36,
          single: true,
        }
        // Better Sidebar's side card: a tab beside Files, Tasks, and Side chat.
        let sideCard = false
        let dropNative = () => {}
        ctx.inject(['betterSidebar'], scoped => {
          sideCard = true
          // Better Sidebar mirrors its tabs into the native sidebar itself.
          dropNative()
          scoped.effect(() => scoped.betterSidebar.registerTab({
            ...descriptor,
            component: ({ scope, visible }) => h(MemoryTab, { sessionId: scope?.sessionId ?? null, visible }),
          }), 'session-memory: side card tab')
          scoped.effect(() => () => { sideCard = false }, 'session-memory: side card presence')
        })
        // Without Better Sidebar, the same view is a tab of DSH's own right sidebar.
        // Waiting a moment lets a Better Sidebar that loads later claim the tab first.
        ctx.inject(['sidebarRightTabs'], scoped => {
          let disposeNative
          const timer = setTimeout(() => {
            if (sideCard) return
            const disposeType = scoped.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_ID,
              title: () => t('title'),
              guide: [{ id: TAB_ID, order: 36, title: () => t('title'), description: () => t('description'), icon: () => TabGlyph(16) }],
            })
            const disposeSlot = scoped.slots.inject('sidebar.right.pane.tab', () => scoped.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS },
              props => h(MemoryTab, { sessionId: typeof props?.sessionId === 'string' ? props.sessionId : null, visible: true })))
            disposeNative = () => {
              disposeNative = undefined
              try { disposeType?.() } catch { /* already gone */ }
              try { disposeSlot?.() } catch { /* already gone */ }
            }
            dropNative = () => disposeNative?.()
          }, 1500)
          scoped.effect(() => () => {
            clearTimeout(timer)
            disposeNative?.()
          }, 'session-memory: native right tab')
        })
      },
    }
  },
})
