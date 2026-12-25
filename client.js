/**
 * dsh-session-memory — browser half: the Memory side card.
 *
 * A "Memory" tab in Better Sidebar's side card (beside Files, Tasks, and
 * Side chat), or in DSH's own right sidebar without Better Sidebar. It shows
 * the memory the current conversation can see, and how that memory is used.
 * It is built from the same kit as the Sessions card (dsh-session-handoff),
 * so the two read as one family.
 *
 * - Header: the Notes / Activity tabs (Activity carries the number of
 *   changes), how many session, workspace, and global notes there are, New
 *   note, and refresh.
 * - Notes: one section per scope — this session's notes, the notes of this
 *   workspace, and the global notes — each a card with its id, title, tags,
 *   who changed it last, and when. A card opens in place to the full text,
 *   with Edit, a move between the three scopes, and Delete. New adds a note by
 *   hand. Pinned under the list are the four folders memory lives in —
 *   session, workspace, global, and deleted — each with its path, copy, and
 *   show-in-folder.
 * - Activity: what happened to memory in this conversation — every note the
 *   agent or the person saved, edited, moved, deleted, or read — newest first
 *   and grouped by day. Tinted count tiles on top show or hide each kind, and
 *   the strip at the bottom counts the rows.
 *
 * Data comes from the Host routes `api/session-memory/*`, polled while the
 * tab is visible (an unchanged store answers with one fingerprint). Plain
 * React without JSX, so the bundle needs no build step; every colour is a
 * --dsw-* theme token and the type follows DSH's own font.
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    /** This card's prefix for class names and custom properties. */
    const P = 'dsm'

    // ==== side-card kit: begin ====================================================
    //
    // Shared by Artifacts (dsh-session-artifacts), Sessions (dsh-session-handoff),
    // and Memory (dsh-session-memory): one type scale, softly tinted blocks, controls,
    // activity timeline, and accessible selected/focus/reduced-motion states.
    //
    // Keep this entire marked block byte-identical in all three plugins. It is
    // copied, not imported, so each ships one browser file without a build step
    // and works independently. kit- names take the local prefix P at runtime.
    //
    // data-tone describes semantic states:
    // accent, done, ok, warn, danger, neutral. Fine print remains compact only
    // where geometry requires it; normal metadata is 12px and body copy 13–14px.

    const KIT_CSS = `
:where(.kit-root,.kit-float){
  --kit-family:var(--dsw-font-family,system-ui,sans-serif);
  --kit-mono:var(--ds-font-family-code,ui-monospace,monospace);
  --kit-font-body:400 14px/22px var(--kit-family);
  --kit-font-strong:600 14px/20px var(--kit-family);
  --kit-font-small:400 13px/20px var(--kit-family);
  --kit-font-meta:400 12px/18px var(--kit-family);
  --kit-font-micro:400 11px/14px var(--kit-family);
  --kit-font-eyebrow:600 12px/18px var(--kit-family);
  --kit-ink:var(--dsw-alias-label-primary,#20242c);
  --kit-ink-2:var(--dsw-alias-label-secondary,#525b68);
  --kit-ink-3:color-mix(in srgb,var(--dsw-alias-label-tertiary,#737b87) 70%,var(--kit-ink-2));
  --kit-accent:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#3b82f6));
  --kit-done:var(--dsw-alias-state-done-primary,var(--dsw-alias-button-info-fill,#6b5cff));
  --kit-ok:var(--dsw-alias-state-success-primary,#1f9d55);
  --kit-warn:var(--dsw-alias-state-warn-primary,#d99a06);
  --kit-warn-ink:var(--dsw-alias-state-warn-label,color-mix(in srgb,var(--kit-warn) 65%,var(--kit-ink)));
  --kit-danger:var(--dsw-alias-state-error-primary,#d33);
  --kit-l1:var(--dsw-alias-border-l1,rgba(127,127,127,.12));
  --kit-l2:var(--dsw-alias-border-l2,rgba(127,127,127,.2));
  --kit-base:#fff;
  --kit-layer:var(--kit-base);
  --kit-surface:var(--kit-base);
  --kit-canvas:var(--kit-base);
  --kit-interaction:var(--kit-brand,var(--kit-accent));
  --kit-hover:color-mix(in srgb,var(--kit-interaction) 7%,var(--kit-layer));
  --kit-selected:color-mix(in srgb,var(--kit-interaction) 12%,var(--kit-layer));
  --kit-selected-ink:color-mix(in srgb,var(--kit-interaction) 78%,var(--kit-ink));
  --kit-panel-shadow:none;
  --kit-ease-out:cubic-bezier(.23,1,.32,1);
  --kit-feedback:120ms;
  --kit-radius:10px;--kit-control-radius:8px;--kit-gutter:16px;
  color:var(--kit-ink);font:var(--kit-font-small);-webkit-font-smoothing:antialiased
}
:where(.kit-root,.kit-float) :where(*,*::before,*::after){box-sizing:border-box}
/* Keep resets below the specificity of the individual components. */
:where(.kit-root,.kit-float) :is(button,input,textarea){font:inherit;color:inherit}
:where(.kit-root,.kit-float) :focus-visible{outline:2px solid var(--kit-accent);outline-offset:-2px}
:where(.kit-root,.kit-float) [data-tone="accent"]{--kit-tone:var(--kit-accent);--kit-tone-ink:color-mix(in srgb,var(--kit-accent) 82%,var(--kit-ink))}
:where(.kit-root,.kit-float) [data-tone="done"]{--kit-tone:var(--kit-done);--kit-tone-ink:color-mix(in srgb,var(--kit-done) 82%,var(--kit-ink))}
:where(.kit-root,.kit-float) [data-tone="ok"]{--kit-tone:var(--kit-ok);--kit-tone-ink:color-mix(in srgb,var(--kit-ok) 82%,var(--kit-ink))}
:where(.kit-root,.kit-float) [data-tone="warn"]{--kit-tone:var(--kit-warn);--kit-tone-ink:var(--kit-warn-ink)}
:where(.kit-root,.kit-float) [data-tone="danger"]{--kit-tone:var(--kit-danger);--kit-tone-ink:color-mix(in srgb,var(--kit-danger) 82%,var(--kit-ink))}
:where(.kit-root,.kit-float) [data-tone="neutral"]{--kit-tone:var(--kit-ink-3);--kit-tone-ink:var(--kit-ink-2)}
.kit-root{flex:1;min-width:0;min-height:0;height:100%;display:flex;flex-direction:column;overflow:hidden;background:var(--kit-canvas);container-type:inline-size;container-name:kit-box}
[data-ds-dark-theme] :where(.kit-root,.kit-float){
  --kit-base:var(--dsw-alias-bg-base,#17181c);
  --kit-layer:var(--dsw-alias-bg-layer-1,var(--kit-base));
  --kit-surface:color-mix(in srgb,var(--kit-ink) 4%,var(--kit-layer))
}
.kit-icon{flex:none;display:block}
.kit-mono{font-family:var(--kit-mono);font-size:12px;overflow-wrap:anywhere}
.kit-faint{margin:0;color:var(--kit-ink-3);font:var(--kit-font-meta)}
.kit-eyebrow{font:var(--kit-font-eyebrow);color:var(--kit-ink-2)}
.kit-pulse{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor;animation:kit-pulse 1.4s ease-in-out infinite}

/* A calm, consistent toolbar; identity colour is separate from status colour. */
.kit-header{flex:none;display:flex;align-items:center;gap:8px;height:48px;padding:0 10px 0 var(--kit-gutter);border-bottom:1px solid var(--kit-l1);background:var(--kit-layer)}
.kit-views{flex:none;display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--kit-l1);border-radius:var(--kit-control-radius);background:var(--kit-surface)}
.kit-views button{display:inline-flex;align-items:center;gap:5px;min-height:27px;padding:0 8px;border:0;border-radius:5px;background:transparent;color:var(--kit-ink-2);font:var(--kit-font-small);font-weight:600;white-space:nowrap;cursor:pointer;transition:background-color var(--kit-feedback) ease,color var(--kit-feedback) ease}
@media (hover:hover) and (pointer:fine){
  .kit-views button:not([aria-selected="true"]):hover,.kit-segment button:not([aria-pressed="true"]):hover:not(:disabled){background:var(--kit-hover);color:var(--kit-selected-ink)}
  .kit-icon-button:hover:not(:disabled):not([data-done="true"]){background:var(--kit-hover);color:var(--kit-selected-ink)}
  .kit-button:hover:not(:disabled){background:var(--kit-hover)}
}
.kit-views button[aria-selected="true"]{background:var(--kit-selected);color:var(--kit-selected-ink)}
.kit-views button[aria-selected="true"]:focus-visible{outline-offset:1px}
.kit-badge{min-width:18px;height:18px;padding:0 5px;border-radius:5px;background:var(--kit-hover);color:var(--kit-ink-2);font:var(--kit-font-micro);line-height:18px;text-align:center;font-variant-numeric:tabular-nums}
.kit-views button[aria-selected="true"] .kit-badge{background:color-mix(in srgb,currentColor 16%,transparent);color:inherit}
.kit-new-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--kit-accent)}
.kit-summary{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;font:var(--kit-font-meta);color:var(--kit-ink-3)}
.kit-summary[data-tone],.kit-summary [data-tone]{color:var(--kit-tone-ink)}
.kit-icon-button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:0;border-radius:var(--kit-control-radius);background:transparent;color:var(--kit-ink-2);cursor:pointer}
.kit-icon-button[data-done="true"]{background:color-mix(in srgb,var(--kit-ok) 10%,var(--kit-layer));color:color-mix(in srgb,var(--kit-ok) 75%,var(--kit-ink))}
.kit-icon-button,.kit-button,.kit-segment button{transition:background-color var(--kit-feedback) ease,color var(--kit-feedback) ease,opacity var(--kit-feedback) ease,scale 110ms var(--kit-ease-out)}
@media (prefers-reduced-motion:no-preference){
  :is(.kit-icon-button,.kit-button):not(:disabled):active:not(:focus-visible){scale:.96}
}
.kit-icon-button:disabled{opacity:.4;cursor:default}
.kit-icon-button[data-size="small"]{width:24px;height:24px;border-radius:6px}
.kit-icon-button[data-spin="true"] svg{animation:kit-spin .8s linear infinite}
.kit-icon-button[aria-expanded="true"]{background:var(--kit-hover);color:var(--kit-ink)}

/* Compact controls share one surface and retain explicit selected states. */
.kit-segment{flex:none;display:inline-flex;gap:2px;padding:2px;border:1px solid var(--kit-l1);border-radius:var(--kit-control-radius);background:var(--kit-surface)}
.kit-segment button{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border:0;border-radius:5px;background:transparent;color:var(--kit-ink-2);font:var(--kit-font-meta);font-weight:600;white-space:nowrap;cursor:pointer}
.kit-segment button[aria-pressed="true"]{background:var(--kit-selected);color:var(--kit-selected-ink)}
.kit-segment button:disabled{opacity:.45;cursor:default}
.kit-banner{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px var(--kit-gutter) 0;color:var(--kit-ink-3);font:var(--kit-font-meta)}
.kit-banner[data-tone]{padding:10px 12px;border:1px solid color-mix(in srgb,var(--kit-tone) 20%,var(--kit-l1));border-radius:var(--kit-radius);background:color-mix(in srgb,var(--kit-tone) 6%,transparent);color:var(--kit-tone-ink);font:var(--kit-font-small)}

/* The body scrolls; a view can instead pin its own toolbar and scroll a child. */
.kit-body{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.kit-body[data-pinned="true"]{overflow:hidden}
.kit-scroll{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;padding-bottom:20px;scrollbar-width:thin}
.kit-scroll>*{flex:none}
.kit-scroll>.kit-empty{flex:1}
.kit-foot{flex:none;display:flex;align-items:center;gap:8px;min-height:42px;padding:8px var(--kit-gutter);border-top:1px solid var(--kit-l1);background:var(--kit-layer);color:var(--kit-ink-3);font:var(--kit-font-meta)}
.kit-foot-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* Empty and loading states use the same rhythm as real content. */
.kit-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:32px 24px;text-align:center;color:var(--kit-ink-3)}
.kit-empty p{margin:0;max-width:300px}
.kit-empty-title{color:var(--kit-ink);font:var(--kit-font-strong)}
.kit-empty-hint{font:var(--kit-font-meta)}
.kit-blank{margin:0;padding:12px 14px;border:1px dashed var(--kit-l2);border-radius:var(--kit-radius);background:var(--kit-surface);color:var(--kit-ink-3)}
.kit-skeleton{display:flex;flex-direction:column;gap:10px;padding:16px var(--kit-gutter)}
.kit-skeleton span{height:60px;border-radius:var(--kit-radius);background:linear-gradient(90deg,var(--kit-l1),var(--kit-l2),var(--kit-l1));background-size:200% 100%;animation:kit-shimmer 1.2s ease-in-out infinite}
.kit-button{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 11px;border:1px solid var(--kit-l2);border-radius:var(--kit-control-radius);background:transparent;font-weight:500;white-space:nowrap;cursor:pointer}
.kit-button[aria-expanded="true"]{background:var(--kit-hover)}
.kit-button:disabled{opacity:.45;cursor:default}
.kit-button[data-size="small"]{height:26px;padding:0 8px;font-weight:400}
.kit-button[data-kind="primary"]{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--kit-ink));color:var(--kit-base)}
.kit-button[data-kind="danger"]{border-color:transparent;background:var(--kit-danger);color:#fff}
.kit-button[data-kind="primary"]:hover:not(:disabled),.kit-button[data-kind="danger"]:hover:not(:disabled){opacity:.9}
.kit-button[data-kind="primary"]:hover:not(:disabled){background:var(--dsw-alias-button-primary-fill,var(--kit-ink))}
.kit-button[data-kind="danger"]:hover:not(:disabled){background:var(--kit-danger)}
.kit-button[data-kind="warning"]{border-color:color-mix(in srgb,var(--kit-danger) 30%,transparent);color:var(--kit-danger)}

/* Count tiles retain their semantic colour: a pale fill and a stronger edge. */
.kit-tiles{flex:none;display:flex;align-items:stretch;gap:6px;padding:14px var(--kit-gutter);border-bottom:1px solid var(--kit-l1)}
.kit-tile{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:8px;border:1px solid var(--kit-l2);border-radius:var(--kit-radius);background:var(--kit-layer);box-shadow:var(--kit-panel-shadow);text-align:left;cursor:pointer;transition:background-color 140ms var(--kit-ease-out),border-color 140ms var(--kit-ease-out)}
@media (hover:hover) and (pointer:fine){
  .kit-tile:hover{background:color-mix(in srgb,var(--kit-tone,var(--kit-ink-3)) 6%,var(--kit-layer));border-color:color-mix(in srgb,var(--kit-tone,var(--kit-ink-3)) 38%,var(--kit-layer))}
}
.kit-tile:active{background:var(--kit-selected)}
.kit-tile-top{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%}
.kit-tile-top svg{flex:none;box-sizing:content-box;padding:3px;border-radius:5px;background:color-mix(in srgb,var(--kit-tone,var(--kit-ink-3)) 14%,transparent);color:var(--kit-tone-ink,var(--kit-ink-3))}
.kit-tile-count{min-width:0;overflow:hidden;text-overflow:ellipsis;font:600 16px/20px var(--kit-family);font-variant-numeric:tabular-nums;color:var(--kit-ink)}
.kit-tile-label{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:400 11.5px/16px var(--kit-family);color:var(--kit-ink-2)}
.kit-tile[data-off="true"]{border-color:var(--kit-l2);border-style:dashed;background:transparent;box-shadow:none}
.kit-tile[data-off="true"] svg{background:transparent;color:var(--kit-ink-3)}
.kit-tile[data-off="true"] .kit-tile-count{color:var(--kit-ink-3)}
.kit-tile[data-off="true"] .kit-tile-label{color:var(--kit-ink-3);text-decoration:line-through;text-decoration-color:currentColor}
.kit-tile[data-empty="true"] .kit-tile-count{color:var(--kit-ink-3)}

/* Sticky day headings, a quiet rail, readable event text and metadata. */
.kit-day{position:sticky;top:0;z-index:1;display:flex;align-items:baseline;gap:8px;margin:0;padding:14px var(--kit-gutter) 10px;background:var(--kit-canvas);font:var(--kit-font-eyebrow);color:var(--kit-ink-2)}
.kit-day-count{font-weight:400;font-variant-numeric:tabular-nums;color:var(--kit-ink-3)}
.kit-timeline{list-style:none;margin:0;padding:2px var(--kit-gutter) 6px}
.kit-timeline>li{position:relative;display:flex;gap:10px;padding:0 0 20px}
.kit-timeline>li:not(:last-child)::before{content:'';position:absolute;left:12.5px;top:30px;bottom:5px;width:1px;background:var(--kit-l1)}
.kit-timeline>li[data-fresh="true"]{animation:kit-drop 180ms var(--kit-ease-out) backwards}
.kit-tl-icon{flex:none;display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;border:1px solid color-mix(in srgb,var(--kit-tone,var(--kit-ink-3)) 20%,var(--kit-l1));background:color-mix(in srgb,var(--kit-tone,transparent) 6%,var(--kit-base));color:var(--kit-tone-ink,var(--kit-ink-3))}
.kit-tl-main{flex:1;min-width:0;padding-top:2px}
.kit-tl-text{color:var(--kit-ink-2);overflow-wrap:anywhere}
.kit-tl-text::after{content:'';display:table;clear:both}
.kit-tl-time{float:right;margin-left:10px;font:var(--kit-font-meta);line-height:20px;font-variant-numeric:tabular-nums;color:var(--kit-ink-3);white-space:nowrap}
.kit-tl-name{font-weight:600;color:var(--kit-ink)}
.kit-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.kit-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;height:22px;padding:0 7px;border:1px solid var(--kit-l1);border-radius:6px;background:var(--kit-surface);color:var(--kit-ink-2);font:var(--kit-font-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kit-chip.kit-mono{font-family:var(--kit-mono);font-size:11.5px}
.kit-chip[data-tone]{border-color:color-mix(in srgb,var(--kit-tone) 25%,var(--kit-l1));color:var(--kit-tone-ink)}
.kit-chip[data-fill="true"]{background:color-mix(in srgb,var(--kit-tone,var(--kit-ink-3)) 7%,transparent)}
.kit-chip[data-dashed="true"]{border-style:dashed}
.kit-quote{margin-top:8px;padding:4px 8px;border:1px solid var(--kit-l1);border-radius:6px;background:var(--kit-surface);color:var(--kit-ink-2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}

/* Keep labels at ordinary sidebar widths; only the tightest layout drops them. */
@container kit-box (max-width:340px){.kit-tiles{gap:4px}.kit-tile{padding:7px 5px}.kit-tile-top{gap:4px}.kit-tile-label{font-size:11px}}
@container kit-box (max-width:280px){.kit-tile{align-items:center}.kit-tile-top svg{padding:2px}.kit-tile-label{display:none}.kit-header{gap:5px}.kit-views button{padding-inline:6px}}
@container kit-box (max-width:300px){.kit-header .kit-summary{display:none}}
@media (hover:none){.kit-icon-button{min-width:30px;min-height:30px}}
@keyframes kit-spin{to{transform:rotate(360deg)}}
@keyframes kit-pulse{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes kit-shimmer{0%{background-position:100% 0}100%{background-position:-100% 0}}
@keyframes kit-rise{from{opacity:.42;transform:translateY(-4px)}to{opacity:1;transform:none}}
@keyframes kit-drop{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
/* Motion is decoration: every state is also written in words. */
@media (prefers-reduced-motion: reduce){
  :where(.kit-root,.kit-float),:where(.kit-root,.kit-float) :where(*,*::before,*::after){animation:none!important;transition:none!important}
}
`

    /** A stylesheet written with `kit-` names, under this card's own prefix. */
    const kitCss = text => text.replace(/\bkit-/gu, `${P}-`)

    function readStored(key) {
      try { return window.localStorage.getItem(key) } catch { return null }
    }

    function writeStored(key, value) {
      try { window.localStorage.setItem(key, value) } catch { /* storage is off; the choice lasts this page */ }
    }

    /** The kinds of activity a reader has hidden, kept across reloads: [hidden, toggle]. */
    function useHidden(key, kinds, initial = []) {
      const [hidden, setHidden] = useState(() => {
        try {
          const stored = readStored(key)
          const list = stored === null ? initial : JSON.parse(stored)
          return new Set(Array.isArray(list) ? list.filter(kind => kinds.includes(kind)) : initial)
        } catch { return new Set(initial) }
      })
      const toggle = useCallback(kind => setHidden((previous) => {
        const next = new Set(previous)
        if (next.has(kind)) next.delete(kind)
        else next.add(kind)
        writeStored(key, JSON.stringify([...next]))
        return next
      }), [key])
      return [hidden, toggle]
    }

    function Icon({ size = 14, d, children, className, ...rest }) {
      return h('svg', { className: `${P}-icon${className ? ` ${className}` : ''}`, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...rest },
        d ? h('path', { d }) : null, children)
    }

    /** The header's view switch, as underlined words: `views` is [{ key, label, title?, badge?, dot? }]. */
    function ViewTabs({ views, value, onChange, label }) {
      return h('div', { className: `${P}-views`, role: 'tablist', 'aria-label': label },
        views.map(view => h('button', {
          key: view.key,
          type: 'button',
          role: 'tab',
          'aria-selected': value === view.key ? 'true' : 'false',
          title: view.title,
          onClick: () => onChange(view.key),
        },
        view.label,
        view.badge ? h('span', { className: `${P}-badge` }, view.badge) : null,
        view.dot ? h('span', { className: `${P}-new-dot`, 'aria-hidden': true }) : null)))
    }

    /** An either-or control: `options` is [{ key, label, title?, icon?, disabled? }]. */
    function Segment({ options, value, onChange, label, title }) {
      return h('div', { className: `${P}-segment`, role: 'group', 'aria-label': label, title },
        options.map(option => h('button', {
          key: option.key,
          type: 'button',
          'aria-pressed': value === option.key ? 'true' : 'false',
          'aria-label': option.title,
          disabled: option.disabled === true,
          onClick: () => onChange(option.key),
        }, option.icon ?? null, option.label)))
    }

    /** One kind of activity as a neutral tile: its glyph, its count, its name. A click hides or shows the kind. */
    function Tile({ tone, icon, count, label, title, shown, onToggle }) {
      return h('button', {
        type: 'button',
        className: `${P}-tile`,
        'data-tone': tone,
        'data-off': shown ? undefined : 'true',
        'data-empty': count === 0 ? 'true' : undefined,
        'aria-pressed': shown ? 'true' : 'false',
        title,
        onClick: onToggle,
      },
      h('span', { className: `${P}-tile-top` }, icon, h('span', { className: `${P}-tile-count` }, String(count))),
      h('span', { className: `${P}-tile-label` }, label))
    }

    /** The heading over one day of a timeline, with how many rows it holds. */
    function DayHead({ label, count }) {
      return h('h3', { className: `${P}-day` }, label, h('span', { className: `${P}-day-count` }, String(count)))
    }

    // ==== side-card kit: end ======================================================

    const NS = 'sessionMemory'
    const TAB_ID = 'session-memory:notes'
    const POLL_MS = 2500
    const HIDDEN_KEY = 'dsh-session-memory:activity-hidden'
    const FOLDERS_KEY = 'dsh-session-memory:folders'

    const DICT = {
      en: {
        'title': 'Memory',
        'description': 'Notes the agent keeps for this session, this workspace, and every session',
        'new': 'New note',
        'refresh': 'Refresh',
        'dismiss': 'Dismiss',
        'view.label': 'View',
        'view.notes': 'Notes',
        'view.activity': 'Activity',
        'search': 'Filter notes',
        'search.none': 'No note matches “{query}”.',
        'section.session': 'Session',
        'section.workspace': 'Workspace',
        'section.global': 'Global',
        'section.session.hint': 'Only this conversation and its subagents see these.',
        'section.workspace.hint': 'Every session opened in this workspace sees these.',
        'section.global.hint': 'Every session sees these.',
        'reveal': 'Show the folder',
        'empty.session': 'No session notes yet.',
        'empty.workspace': 'No workspace notes yet.',
        'empty.workspace.none': 'This conversation has no workspace folder to keep notes in.',
        'empty.global': 'No global notes yet.',
        'by.agent': 'by agent',
        'by.user': 'by you',
        'by.unknown': 'edited outside the card',
        'by.named': 'by {name}',
        'edit': 'Edit',
        'delete': 'Delete',
        'delete.confirm': 'Delete {id}? It moves to the trash folder.',
        'cancel': 'Cancel',
        'save': 'Save',
        'saving': 'Saving…',
        'move.label': 'Move to',
        'copy': 'Copy',
        'copied': 'Copied',
        'editor.new': 'New note',
        'editor.edit': 'Edit {id}',
        'editor.scope': 'Scope',
        'editor.title': 'Title',
        'editor.title.placeholder': 'A few words naming the fact',
        'editor.abstract': 'Abstract',
        'editor.abstract.placeholder': 'One or two sentences: what this note answers. This is the line the agent reads in its prompt.',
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
        'activity.emptyHint': 'Each time the agent or you save, edit, move, delete, or read a note, the step is recorded here, newest first.',
        'activity.filtered': 'Every kind is hidden. Click a count above to show it again.',
        'actor.agent': 'Agent',
        'actor.user': 'You',
        'actor.unknown': 'Unknown',
        'op.write': 'saved',
        'op.edit': 'edited',
        'op.move': 'moved',
        'op.delete': 'deleted',
        'op.read': 'read',
        'stat.write': 'Saved',
        'stat.edit': 'Edited',
        'stat.move': 'Moved',
        'stat.delete': 'Deleted',
        'stat.read': 'Reads',
        'stat.label': 'Kinds of activity',
        'stat.write.hint': 'new notes',
        'stat.edit.hint': 'changes to a note',
        'stat.move.hint': 'notes moved between the three scopes',
        'stat.delete.hint': 'notes moved to the trash folder',
        'stat.read.hint': 'notes read, listed, or searched',
        'stat.show': 'click to show',
        'stat.hide': 'click to hide',
        'activity.count.one': '{count} entry',
        'activity.count.other': '{count} entries',
        'activity.hidden': '{count} hidden',
        'activity.notes': '{count} notes',
        'op.list': 'listed',
        'op.search': 'searched',
        'field.title': 'title',
        'field.abstract': 'abstract',
        'field.content': 'text',
        'field.tags': 'tags',
        'scope.session': 'session',
        'scope.workspace': 'workspace',
        'scope.global': 'global',
        'scope.all': 'all',
        'day.today': 'Today',
        'day.yesterday': 'Yesterday',
        'paths.session': 'Session',
        'paths.workspace': 'Workspace',
        'paths.global': 'Global',
        'paths.none': 'no workspace',
        'paths.trash': 'Trash',
        'paths.title': 'Folders',
        'paths.hint': 'Where memory is kept on disk',
        'error.load': 'Memory could not be read: {message}',
        'noSession': 'Open a conversation to see its memory.',
      },
      zh: {
        'title': '记忆',
        'description': 'Agent 为本会话、本工作区和所有会话保存的笔记',
        'new': '新建笔记',
        'refresh': '刷新',
        'dismiss': '关闭',
        'view.label': '视图',
        'view.notes': '笔记',
        'view.activity': '动态',
        'search': '筛选笔记',
        'search.none': '没有笔记匹配“{query}”。',
        'section.session': '会话',
        'section.workspace': '工作区',
        'section.global': '全局',
        'section.session.hint': '只有本会话及其子代理能看到。',
        'section.workspace.hint': '在本工作区打开的每个会话都能看到。',
        'section.global.hint': '所有会话都能看到。',
        'reveal': '在文件夹中显示',
        'empty.session': '还没有会话笔记。',
        'empty.workspace': '还没有工作区笔记。',
        'empty.workspace.none': '本会话没有工作区目录，无法存放工作区笔记。',
        'empty.global': '还没有全局笔记。',
        'by.agent': 'Agent 修改',
        'by.user': '你修改',
        'by.unknown': '插件外修改',
        'by.named': '{name} 修改',
        'edit': '编辑',
        'delete': '删除',
        'delete.confirm': '删除 {id}？它会移到回收文件夹。',
        'cancel': '取消',
        'save': '保存',
        'saving': '保存中…',
        'move.label': '移到',
        'copy': '复制',
        'copied': '已复制',
        'editor.new': '新建笔记',
        'editor.edit': '编辑 {id}',
        'editor.scope': '范围',
        'editor.title': '标题',
        'editor.title.placeholder': '几个词，说明这条笔记是什么',
        'editor.abstract': '摘要',
        'editor.abstract.placeholder': '一两句话说清这条笔记回答什么——Agent 在 prompt 里看到的就是这一行。',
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
        'activity.emptyHint': 'Agent 或你每次保存、编辑、移动、删除或读取笔记，都会记录在这里，最新的在最上面。',
        'activity.filtered': '所有类型都被隐藏了，点上面的数字可以重新显示。',
        'actor.agent': 'Agent',
        'actor.user': '你',
        'actor.unknown': '未知来源',
        'op.write': '保存了',
        'op.edit': '编辑了',
        'op.move': '移动了',
        'op.delete': '删除了',
        'op.read': '读取了',
        'stat.write': '保存',
        'stat.edit': '编辑',
        'stat.move': '移动',
        'stat.delete': '删除',
        'stat.read': '读取',
        'stat.label': '动态类型',
        'stat.write.hint': '新保存的笔记',
        'stat.edit.hint': '对笔记的修改',
        'stat.move.hint': '在三种范围之间移动的笔记',
        'stat.delete.hint': '移到回收文件夹的笔记',
        'stat.read.hint': '读取、列出或搜索笔记',
        'stat.show': '点击显示',
        'stat.hide': '点击隐藏',
        'activity.count.one': '{count} 条动态',
        'activity.count.other': '{count} 条动态',
        'activity.hidden': '已隐藏 {count} 条',
        'activity.notes': '{count} 条',
        'op.list': '列出了',
        'op.search': '搜索了',
        'field.title': '标题',
        'field.abstract': '摘要',
        'field.content': '内容',
        'field.tags': '标签',
        'scope.session': '会话',
        'scope.workspace': '工作区',
        'scope.global': '全局',
        'scope.all': '全部',
        'day.today': '今天',
        'day.yesterday': '昨天',
        'paths.session': '会话',
        'paths.workspace': '工作区',
        'paths.global': '全局',
        'paths.none': '无工作区',
        'paths.trash': '回收站',
        'paths.title': '文件夹',
        'paths.hint': '记忆在磁盘上的存放位置',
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
      const version = useRef(null)
      const alive = useRef(true)
      const target = useRef(sessionId)
      target.current = sessionId

      const load = useCallback(async ({ force = false } = {}) => {
        const id = target.current
        if (typeof id !== 'string' || id === '') return
        try {
          const value = await call('state', { sessionId: id, since: force ? undefined : version.current ?? undefined })
          if (!alive.current || target.current !== id) return
          setError(null)
          if (value.unchanged === true) return
          version.current = value.version
          setData(value)
        } catch (failure) {
          if (alive.current) setError(failure instanceof Error ? failure.message : String(failure))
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

      const reload = useCallback(() => load({ force: true }), [load])
      return { data, error, reload }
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

    /** The active DSH locale id, read lazily so a language switch reaches dates too. */
    let localeReader = () => undefined
    const uiLocale = () => {
      try { return localeReader() } catch { return undefined }
    }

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
      return date.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })
    }

    /** A row's time: how long ago within the hour, the clock time after that. */
    function rowTime(iso, now, t) {
      return now - timeOf(iso) < 3_600_000 ? relativeTime(iso, now, t) : clock(iso)
    }

    function fullDate(iso) {
      const date = new Date(timeOf(iso))
      return date.toLocaleString(uiLocale(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    }

    function dayLabel(iso, now, t) {
      const date = new Date(timeOf(iso))
      const today = new Date(now)
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
      const ms = date.getTime()
      if (ms >= start) return t('day.today')
      // Calendar arithmetic, so a daylight-saving change cannot shift the boundary by an hour.
      if (ms >= new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime()) return t('day.yesterday')
      const sameYear = date.getFullYear() === today.getFullYear()
      return date.toLocaleDateString(uiLocale(), sameYear
        ? { month: 'short', day: 'numeric', weekday: 'short' }
        : { year: 'numeric', month: 'short', day: 'numeric' })
    }

    function shortSession(id) {
      const text = String(id ?? '').replace(/^session-/u, '')
      return text.length > 8 ? text.slice(0, 8) : text
    }

    function matches(note, query) {
      const needle = query.trim().toLowerCase()
      if (needle === '') return true
      return `${note.id}\n${note.title}\n${note.abstract ?? ''}\n${note.content}\n${(note.tags ?? []).join(' ')}`.toLowerCase().includes(needle)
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

    const PlusIcon = () => h(Icon, { size: 15, d: 'M12 5v14M5 12h14' })
    const RefreshIcon = () => h(Icon, { size: 14, d: 'M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4' })
    const FolderIcon = () => h(Icon, { size: 13, d: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z' })
    const SearchIcon = () => h(Icon, { size: 13 }, h('circle', { cx: 11, cy: 11, r: 6.5 }), h('path', { d: 'm16 16 4 4' }))
    const EditIcon = () => h(Icon, { size: 13, d: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' })
    const TrashIcon = () => h(Icon, { size: 13, d: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3' })
    const GlobeIcon = ({ size = 13 }) => h(Icon, { size }, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5S14.5 18.1 12 20.5M12 3.5C9.5 5.9 8.4 8.7 8.4 12s1.1 6.1 3.6 8.5' }))
    const CubeIcon = ({ size = 13 }) => h(Icon, { size }, h('path', { d: 'M12 3.4 20 7.7v8.6L12 20.6 4 16.3V7.7z' }), h('path', { d: 'M4 7.7 12 12l8-4.3M12 12v8.6' }))
    const ChatIcon = ({ size = 13 }) => h(Icon, { size, d: 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z' })
    const CopyIcon = () => h(Icon, { size: 12 }, h('rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }), h('path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' }))
    const CheckIcon = () => h(Icon, { size: 12, d: 'm5 12.5 4.5 4.5L19 7' })
    const CloseIcon = () => h(Icon, { size: 12, d: 'M6 6l12 12M18 6 6 18' })
    const ChevronIcon = () => h(Icon, { size: 12, d: 'm6 9 6 6 6-6' })

    const OP_ICON = {
      write: 'M12 5v14M5 12h14',
      edit: 'M4 20h4L19 9l-4-4L4 16z',
      move: 'M5 12h13m-5-5 5 5-5 5',
      delete: 'M5 7h14M9 7V4h6v3M7 7l1 12h8l1-12',
      read: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
      list: 'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01',
    }

    /** The colour each kind of change wears, on its tile and down the timeline. */
    const OP_TONE = { write: 'ok', edit: 'accent', move: 'done', delete: 'danger' }

    /** The three scopes, narrowest first: this conversation, its workspace, everything. */
    const SCOPES = ['session', 'workspace', 'global']

    /** The colour of each scope, and its mark: a chat, a box, a globe. */
    const SCOPE_TONE = { session: 'accent', workspace: 'ok', global: 'done' }
    const SCOPE_ICON = { session: ChatIcon, workspace: CubeIcon, global: GlobeIcon }

    /** Where the limits of each scope live in the card's state. */
    const SCOPE_LIMIT = { session: 'maxSessionNotes', workspace: 'maxWorkspaceNotes', global: 'maxGlobalNotes' }

    /** A teal memory store; the same open silhouette as the bundle icon. */
    function TabGlyph(size) {
      const s = typeof size === 'number' ? size : 16
      return h('span', { className: 'dsm-tab-glyph' },
        h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('ellipse', { cx: 12, cy: 6.2, rx: 7.5, ry: 3, fill: 'currentColor', fillOpacity: .08 }),
          h('path', { d: 'M4.5 6.2v11.6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6.2' }),
          h('path', { d: 'M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3' })))
    }

    // ---- pieces -------------------------------------------------------------------

    function Editor({ initial, t, limits, onSave, onCancel }) {
      const [scope, setScope] = useState(initial.scope)
      const [title, setTitle] = useState(initial.title ?? '')
      const [abstract, setAbstract] = useState(initial.abstract ?? '')
      const [content, setContent] = useState(initial.content ?? '')
      const [tags, setTags] = useState((initial.tags ?? []).join(', '))
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState(null)
      const titleRef = useRef(null)
      const abstractRef = useRef(null)
      const areaRef = useRef(null)
      useEffect(() => { titleRef.current?.focus() }, [])
      // Both text boxes grow with what is in them: the abstract to five lines at
      // most, the body much further.
      useEffect(() => {
        const box = abstractRef.current
        if (box === null) return
        box.style.height = 'auto'
        box.style.height = `${Math.min(Math.max(box.scrollHeight, 52), 120)}px`
      }, [abstract])
      useEffect(() => {
        const area = areaRef.current
        if (area === null) return
        area.style.height = 'auto'
        area.style.height = `${Math.min(Math.max(area.scrollHeight, 84), 320)}px`
      }, [content])
      const maxTitle = limits?.maxTitleChars ?? 120
      const maxAbstract = limits?.maxAbstractChars ?? 200
      // A new note needs all three parts. An old note without an abstract may
      // be saved as it is; an abstract the person emptied is cleared on purpose.
      const needsAbstract = initial.id === undefined
      const ready = title.trim() !== '' && content.trim() !== '' && (!needsAbstract || abstract.trim() !== '')
        && title.length <= maxTitle && abstract.length <= maxAbstract && !saving
      const submit = async () => {
        if (!ready) return
        setSaving(true)
        setError(null)
        try {
          await onSave({ id: initial.id, scope, title: title.trim(), abstract: abstract.trim(), content, tags: tags.split(',').map(item => item.trim()).filter(Boolean) })
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          setSaving(false)
        }
      }
      const onKeyDown = event => {
        if (event.key === 'Escape') { event.preventDefault(); onCancel() }
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit() }
      }
      return h('form', { className: 'dsm-editor', 'data-scope': scope, 'data-tone': SCOPE_TONE[scope], onKeyDown, onSubmit: event => { event.preventDefault(); submit() } },
        h('div', { className: 'dsm-editor-head' },
          h('span', { className: 'dsm-editor-title' }, initial.id ? t('editor.edit', { id: initial.id }) : t('editor.new')),
          h(Segment, {
            label: t('editor.scope'),
            value: scope,
            onChange: setScope,
            options: SCOPES.map(value => ({
              key: value,
              label: t(`scope.${value}`),
              icon: h(SCOPE_ICON[value], { size: 11 }),
              title: t(`section.${value}.hint`),
            })),
          })),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.title'),
            h('span', { className: 'dsm-counter', 'data-over': title.length > maxTitle ? 'true' : undefined }, `${title.length}/${maxTitle}`)),
          h('input', { ref: titleRef, className: 'dsm-input', value: title, placeholder: t('editor.title.placeholder'), onChange: event => setTitle(event.target.value.replace(/\n/gu, ' ')) })),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.abstract'),
            h('span', { className: 'dsm-counter', 'data-over': abstract.length > maxAbstract ? 'true' : undefined }, `${abstract.length}/${maxAbstract}`)),
          h('textarea', {
            ref: abstractRef,
            className: 'dsm-input dsm-area dsm-area-short',
            rows: 2,
            value: abstract,
            placeholder: t('editor.abstract.placeholder'),
            onChange: event => setAbstract(event.target.value.replace(/\s*\n\s*/gu, ' ')),
          })),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.content'),
            h('span', { className: 'dsm-counter' }, String(content.length))),
          h('textarea', { ref: areaRef, className: 'dsm-input dsm-area', value: content, placeholder: t('editor.content.placeholder'), onChange: event => setContent(event.target.value) })),
        h('label', { className: 'dsm-field' },
          h('span', { className: 'dsm-field-label' }, t('editor.tags')),
          h('input', { className: 'dsm-input', value: tags, placeholder: t('editor.tags.placeholder'), onChange: event => setTags(event.target.value) })),
        error === null ? null : h('p', { className: 'dsm-error' }, error),
        h('div', { className: 'dsm-editor-actions' },
          h('span', { className: 'dsm-faint dsm-editor-hint' }, '⌘↵'),
          h('button', { type: 'button', className: 'dsm-button', onClick: onCancel }, t('cancel')),
          h('button', { type: 'submit', className: 'dsm-button', 'data-kind': 'primary', disabled: !ready }, saving ? t('saving') : t('save'))))
    }

    function Tags({ tags }) {
      return tags.map(tag => h('span', { key: tag, className: 'dsm-chip' }, `#${tag}`))
    }

    /**
     * Whether a card names the note's last editor. A person, a file changed
     * outside the plugin, or an agent other than this conversation's own is
     * news. Only a session note records its last writer's session; a workspace
     * or global note keeps the session that created it, so a named agent on a
     * shared note is always shown — another conversation in scope may have
     * written it.
     */
    function showsAuthor(note, sessionId) {
      if (typeof note.updatedByName === 'string' && note.updatedByName !== '') {
        return note.scope !== 'session' || note.session !== sessionId
      }
      return note.updatedBy !== 'agent'
    }

    function NoteCard({ note, open, onToggle, now, t, actions, sessionId }) {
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
      // The abstract is the note in one sentence, set below the title in quieter
      // type; a note written before abstracts existed falls back to the start of
      // its body, as the prompt index does.
      const gist = note.abstract ?? plain(note.content)
      const tags = note.tags ?? []
      // Who last changed it: the agent's own name when the store could give one,
      // the person, or a file this plugin never wrote.
      const named = typeof note.updatedByName === 'string' && note.updatedByName !== ''
      const by = named ? t('by.named', { name: note.updatedByName })
        : note.updatedBy === 'user' ? t('by.user')
          : note.updatedBy === 'unknown' ? t('by.unknown')
            : t('by.agent')
      // The card names the author only when it is news: a person, a file edited
      // outside the card, or an agent other than this conversation's own — and
      // any named agent on a shared note, whose writer session is not recorded.
      const showBy = showsAuthor(note, sessionId)
      return h('li', { className: 'dsm-card', 'data-note-id': note.id, 'data-scope': note.scope, 'data-tone': SCOPE_TONE[note.scope], 'data-open': open ? 'true' : undefined, 'data-by': note.updatedBy },
          h('button', { type: 'button', className: 'dsm-card-main', 'aria-expanded': open ? 'true' : 'false', onClick: onToggle },
          h('span', { className: 'dsm-card-heading' },
            h('span', { className: 'dsm-card-title' }, note.title),
            h('span', { className: 'dsm-card-chevron', 'aria-hidden': true }, h(ChevronIcon))),
          open ? null : h('span', { className: 'dsm-card-abstract' }, gist),
          h('span', { className: 'dsm-card-top' },
            h('span', { className: 'dsm-id' }, note.id),
            h('span', { className: 'dsm-when', title: fullDate(note.updated) }, relativeTime(note.updated, now, t))),
          open || tags.length === 0 && !showBy ? null : h('span', { className: 'dsm-card-foot' },
            h(Tags, { tags }),
            showBy ? h('span', { className: 'dsm-by' }, by) : null)),
        open ? h('div', { className: 'dsm-card-open' },
          // Open, the abstract becomes the deck over the body — but only when the
          // note really has one: for an older note the gist is its body, and the
          // first lines would appear twice.
          note.abstract === undefined ? null : h('div', { className: 'dsm-card-abstract dsm-card-deck' }, note.abstract),
          h(NoteBody, { text: note.content }),
          tags.length === 0 ? null : h('div', { className: 'dsm-card-tags' }, h(Tags, { tags })),
          h('div', { className: 'dsm-meta' },
            h('span', null, t('updated', { when: fullDate(note.updated) }), ' · ', by),
            note.created !== note.updated ? h('span', null, t('created', { when: fullDate(note.created) })) : null,
            note.scope !== 'session' && note.session ? h('span', null, t('from.session', { id: shortSession(note.session) })) : null),
          error === null ? null : h('p', { className: 'dsm-error' }, error),
          confirming
            ? h('div', { className: 'dsm-confirm' },
              h('span', null, t('delete.confirm', { id: note.id })),
              h('span', { className: 'dsm-confirm-actions' },
                h('button', { type: 'button', className: 'dsm-button', onClick: () => setConfirming(false) }, t('cancel')),
                h('button', { type: 'button', className: 'dsm-button', 'data-kind': 'danger', disabled: working, onClick: () => act(() => actions.remove(note)) }, t('delete'))))
            : h('div', { className: 'dsm-actions' },
              h('div', { className: 'dsm-actions-row' },
                h('button', { type: 'button', className: 'dsm-button', 'data-size': 'small', onClick: () => actions.edit(note) }, h(EditIcon), t('edit')),
                h('button', { type: 'button', className: 'dsm-button', 'data-size': 'small', 'data-kind': 'warning', onClick: () => setConfirming(true) }, h(TrashIcon), t('delete'))),
              h('div', { className: 'dsm-move' },
                h('span', { className: 'dsm-move-label' }, t('move.label')),
                h(Segment, {
                  label: t('move.label'),
                  value: note.scope,
                  onChange: scope => { if (scope !== note.scope && !working) act(() => actions.move(note, scope)) },
                  options: SCOPES.map(value => ({
                    key: value,
                    label: t(`scope.${value}`),
                    icon: h(SCOPE_ICON[value], { size: 11 }),
                    title: t(`section.${value}.hint`),
                    disabled: working,
                  })),
                })))) : null)
    }

    function Section({ scope, total, capacity, hint, t, children }) {
      return h('section', { className: 'dsm-section', 'data-scope': scope, 'data-tone': SCOPE_TONE[scope] },
        h('header', { className: 'dsm-section-head' },
          h('span', { className: 'dsm-section-mark' }, h(SCOPE_ICON[scope], { size: 13 })),
          h('span', { className: 'dsm-eyebrow' }, t(`section.${scope}`)),
          h('span', { className: 'dsm-section-count', title: hint ?? t(`section.${scope}.hint`) }, `${total}/${capacity}`)),
        h('div', { className: 'dsm-meter', 'aria-hidden': true }, h('span', { style: { width: `${Math.min(100, (total / Math.max(capacity, 1)) * 100)}%` } })),
        children)
    }

    function NotesView({ data, query, setQuery, openId, setOpenId, editor, setEditor, now, t, actions, onReveal, sessionId }) {
      const notesOf = scope => data[scope] ?? []
      const filtered = useMemo(() => Object.fromEntries(SCOPES.map(scope => [scope, (data[scope] ?? []).filter(note => matches(note, query))])), [data, query])
      const total = SCOPES.reduce((sum, scope) => sum + (data[scope] ?? []).length, 0)
      const renderList = scope => {
        if (notesOf(scope).length === 0) {
          const none = scope === 'workspace' && data.workspacePath === null ? 'empty.workspace.none' : `empty.${scope}`
          return h('p', { className: 'dsm-blank' }, t(none))
        }
        if (filtered[scope].length === 0) return null
        return h('ul', { className: 'dsm-list' }, filtered[scope].map(note => editor?.id === note.id
          ? h('li', { key: note.id, className: 'dsm-editor-slot' }, h(Editor, { initial: note, t, limits: data.limits, onSave: actions.save, onCancel: () => setEditor(null) }))
          : h(NoteCard, { key: note.id, note, now, t, actions, sessionId, open: openId === note.id, onToggle: () => setOpenId(openId === note.id ? null : note.id) })))
      }
      const nothing = query.trim() !== '' && SCOPES.every(scope => filtered[scope].length === 0)
      return h(React.Fragment, null, h('div', { className: 'dsm-scroll' }, h('div', { className: 'dsm-notes' },
        total > 4 || query !== '' ? h('label', { className: 'dsm-search' },
          h(SearchIcon),
          h('input', { value: query, placeholder: t('search'), 'aria-label': t('search'), onChange: event => setQuery(event.target.value), onKeyDown: event => { if (event.key === 'Escape') setQuery('') } })) : null,
        editor !== null && editor.id === undefined
          ? h('div', { className: 'dsm-new' }, h(Editor, { initial: editor, t, limits: data.limits, onSave: actions.save, onCancel: () => setEditor(null) }))
          : null,
        nothing ? h('p', { className: 'dsm-blank dsm-nothing' }, t('search.none', { query })) : null,
        SCOPES.map(scope => h(Section, {
          key: scope,
          scope,
          total: notesOf(scope).length,
          capacity: data.limits[SCOPE_LIMIT[scope]],
          hint: scope === 'workspace' && data.workspacePath ? `${t('section.workspace.hint')}\n${data.workspacePath}` : undefined,
          t,
        }, renderList(scope))))),
      h(FoldersPanel, { data, t, onReveal }))
    }

    /** Every lookup — reading by id, listing, searching — is one stat kind. */
    const kindOf = entry => (entry.op === 'read' || entry.op === 'list' ? 'read' : entry.op)

    /** A note id carries its scope: w is the workspace, g is global, everything else is this session. */
    const scopeOfId = id => {
      const text = String(id ?? '')
      return text.startsWith('g') ? 'global' : text.startsWith('w') ? 'workspace' : 'session'
    }

    const STAT_KINDS = ['write', 'edit', 'move', 'delete', 'read']

    /**
     * A note named in a row: its id and its title. It opens the note while the
     * note exists, and is struck through once the note is gone.
     */
    function NoteLink({ id, title, live, onPick }) {
      const badge = h('span', { className: 'dsm-id', 'data-tone': SCOPE_TONE[scopeOfId(id)], 'data-dead': live ? undefined : 'true' }, id)
      const words = title ? [' ', h('span', { key: 'title', className: 'dsm-tl-title' }, title)] : []
      if (!live) return h('span', { className: 'dsm-tl-note', 'data-dead': 'true' }, badge, ...words)
      // A span, not a button: a button is laid out as one unbreakable box, so a
      // long title would jump to the next line whole instead of wrapping.
      return h('span', {
        role: 'button',
        tabIndex: 0,
        className: 'dsm-tl-note',
        onClick: () => onPick(id),
        onKeyDown: (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onPick(id)
        },
      }, badge, ...words)
    }

    /**
     * Who a row names: the session that wrote it, under the name it went by when
     * the log recorded one, and the plain role when it did not — a person at the
     * card, an agent that had no name yet, or a change nothing could attribute.
     */
    function entryAuthor(entry, t) {
      if (entry.actor === 'user') return t('actor.user')
      if (typeof entry.author === 'string' && entry.author !== '') return entry.author
      return entry.actor === 'unknown' ? t('actor.unknown') : t('actor.agent')
    }

    /**
     * What a row names after its verb, and the chips under the sentence: the
     * notes for a change or a read, the fields for an edit, the query and the
     * count for a lookup.
     */
    function entryParts(entry, t, known, onPick) {
      if (entry.op === 'read') {
        const ids = Array.isArray(entry.ids) ? entry.ids : []
        const head = ids.slice(0, 4)
        return {
          objects: [
            ...head.map(id => h(NoteLink, { key: id, id, live: known.has(id), onPick })),
            ...(ids.length > head.length ? [h('span', { key: 'more', className: 'dsm-tl-more' }, `+${ids.length - head.length}`)] : []),
          ],
          chips: [],
        }
      }
      if (entry.op === 'list') {
        return {
          objects: [],
          chips: [
            entry.query ? { key: 'query', text: `\u201c${entry.query}\u201d`, mono: true } : { key: 'scope', text: t(`scope.${entry.scope ?? 'all'}`) },
            { key: 'count', text: t('activity.notes', { count: entry.count ?? 0 }) },
          ],
        }
      }
      const id = String(entry.id ?? '?')
      const target = h(NoteLink, { key: 'id', id, title: entry.title ?? '', live: known.has(id) && entry.op !== 'delete', onPick })
      if (entry.op === 'move') {
        return {
          objects: [h(NoteLink, { key: 'from', id: String(entry.from ?? '?'), live: false }), h('span', { key: 'arrow', className: 'dsm-tl-more' }, '\u2192'), target],
          chips: [],
        }
      }
      const fields = entry.op === 'edit' && Array.isArray(entry.fields) ? entry.fields : []
      return { objects: [target], chips: fields.map(field => ({ key: field, text: t(`field.${field}`) })) }
    }

    /**
     * The Activity view: what happened to memory in this conversation, newest
     * first and grouped by day, under one count tile per kind of change. The
     * strip at the bottom counts the rows, and the ones the tiles hide.
     */
    function ActivityView({ data, now, t, onPick }) {
      const [hidden, toggle] = useHidden(HIDDEN_KEY, STAT_KINDS, ['read'])
      const entries = data.activity ?? []
      const counts = useMemo(() => {
        const total = { write: 0, edit: 0, move: 0, delete: 0, read: 0 }
        for (const entry of entries) total[kindOf(entry)] += 1
        return total
      }, [entries])
      const shown = entries.filter(entry => !hidden.has(kindOf(entry)))
      const known = new Set(SCOPES.flatMap(scope => (data[scope] ?? []).map(note => note.id)))
      const groups = []
      for (const entry of shown) {
        const day = dayLabel(entry.at, now, t)
        if (groups.length === 0 || groups[groups.length - 1].day !== day) groups.push({ day, items: [] })
        groups[groups.length - 1].items.push(entry)
      }
      return h(React.Fragment, null,
        entries.length === 0 ? null : h('div', { className: 'dsm-tiles', role: 'group', 'aria-label': t('stat.label') },
          STAT_KINDS.map(kind => h(Tile, {
            key: kind,
            tone: OP_TONE[kind] ?? 'neutral',
            icon: h(Icon, { size: 12, d: OP_ICON[kind] }),
            count: counts[kind],
            label: t(`stat.${kind}`),
            title: `${t(`stat.${kind}`)} \u2014 ${t(`stat.${kind}.hint`)} \u00b7 ${t(hidden.has(kind) ? 'stat.show' : 'stat.hide')}`,
            shown: !hidden.has(kind),
            onToggle: () => toggle(kind),
          }))),
        h('div', { className: 'dsm-scroll' },
          entries.length === 0
            ? h('div', { className: 'dsm-empty' }, TabGlyph(28), h('p', { className: 'dsm-empty-title' }, t('activity.empty')), h('p', { className: 'dsm-empty-hint' }, t('activity.emptyHint')))
            : shown.length === 0
              ? h('p', { className: 'dsm-blank dsm-filtered' }, t('activity.filtered'))
              : groups.map(group => h('section', { key: group.day },
                h(DayHead, { label: group.day, count: group.items.length }),
                h('ol', { className: 'dsm-timeline' }, group.items.map((entry, index) => {
                  const { objects, chips } = entryParts(entry, t, known, onPick)
                  return h('li', { key: `${entry.at}-${index}`, 'data-op': entry.op, 'data-tone': OP_TONE[entry.op], 'data-actor': entry.actor },
                    h('span', { className: 'dsm-tl-icon' }, h(Icon, { size: 12, d: OP_ICON[entry.op] ?? OP_ICON.list })),
                    h('div', { className: 'dsm-tl-main' },
                      h('div', { className: 'dsm-tl-text' },
                        h('time', { className: 'dsm-tl-time', dateTime: entry.at, title: fullDate(entry.at) }, rowTime(entry.at, now, t)),
                        h('span', { className: 'dsm-tl-name' }, entryAuthor(entry, t)),
                        ' ',
                        t(`op.${entry.op !== 'list' ? entry.op : entry.query ? 'search' : 'list'}`),
                        ...objects.flatMap((node, at) => [' ', h(React.Fragment, { key: `o${at}` }, node)])),
                      chips.length === 0 ? null : h('div', { className: 'dsm-chips' }, chips.map(chip => h('span', {
                        key: chip.key,
                        className: `dsm-chip${chip.mono ? ' dsm-mono' : ''}`,
                      }, chip.text)))))
                }))))),
        h('div', { className: 'dsm-foot' },
          h('span', { className: 'dsm-foot-text' },
            t(shown.length === 1 ? 'activity.count.one' : 'activity.count.other', { count: shown.length }),
            entries.length > shown.length ? ` \u00b7 ${t('activity.hidden', { count: entries.length - shown.length })}` : null)))
    }

    function PathRow({ label, path, tone, t, onReveal }) {
      const [copied, setCopied] = useState(false)
      // A workspace folder does not exist until the conversation has one.
      if (typeof path !== 'string' || path === '') {
        return h('div', { className: 'dsm-path', 'data-tone': 'neutral' },
          h('span', { className: 'dsm-path-label' }, h('span', { className: 'dsm-path-word' }, label)),
          h('code', { className: 'dsm-path-value', 'data-missing': 'true' }, t('paths.none')))
      }
      return h('div', { className: 'dsm-path', 'data-tone': tone },
        h('span', { className: 'dsm-path-label' }, h('span', { className: 'dsm-path-word' }, label)),
        h('code', { className: 'dsm-path-value', title: path }, h('bdi', null, path)),
        h('button', { type: 'button', className: 'dsm-icon-button', 'data-size': 'small', title: copied ? t('copied') : t('copy'), 'aria-label': t('copy'),
          'data-done': copied ? 'true' : undefined,
          onClick: async () => { if (await copyText(path)) { setCopied(true); setTimeout(() => setCopied(false), 1200) } } }, copied ? h(CheckIcon) : h(CopyIcon)),
        onReveal ? h('button', { type: 'button', className: 'dsm-icon-button', 'data-size': 'small', title: t('reveal'), 'aria-label': t('reveal'), onClick: onReveal }, h(FolderIcon)) : null)
    }

    /**
     * The four folders memory lives in — this session's notes, this
     * workspace's, the global notes, and the deleted ones — pinned under the
     * Notes list, each with its path, a copy button, and a button that shows
     * the folder. The heading folds the rows away; the choice is kept across
     * reloads.
     */
    function FoldersPanel({ data, t, onReveal }) {
      const [open, setOpen] = useState(() => readStored(FOLDERS_KEY) !== 'closed')
      const toggle = () => setOpen((previous) => {
        writeStored(FOLDERS_KEY, previous ? 'closed' : 'open')
        return !previous
      })
      return h('section', { className: 'dsm-folders', 'data-open': open ? 'true' : undefined },
        h('button', { type: 'button', className: 'dsm-folders-head', 'aria-expanded': open ? 'true' : 'false', title: t('paths.hint'), onClick: toggle },
          h(FolderIcon),
          h('span', { className: 'dsm-eyebrow' }, t('paths.title')),
          h(ChevronIcon)),
        open ? h('div', { className: 'dsm-paths' },
          h(PathRow, { label: t('paths.session'), path: data.paths.session, tone: 'accent', t, onReveal: () => onReveal('session') }),
          h(PathRow, { label: t('paths.workspace'), path: data.paths.workspace ?? '', tone: 'ok', t, onReveal: () => onReveal('workspace') }),
          h(PathRow, { label: t('paths.global'), path: data.paths.global, tone: 'done', t, onReveal: () => onReveal('global') }),
          h(PathRow, { label: t('paths.trash'), path: data.paths.trash, tone: 'danger', t, onReveal: () => onReveal('trash') })) : null)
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
          return h('div', { className: 'dsm-root' }, h('div', { className: 'dsm-empty' }, TabGlyph(28), h('p', { className: 'dsm-empty-title' }, t('noSession'))))
        }
        const data = memory.data
        // The tab badge counts changes to memory, not lookups.
        const changes = data === null ? 0 : (data.activity ?? []).filter(entry => kindOf(entry) !== 'read').length
        const refresh = () => {
          setSpinning(true)
          memory.reload().finally(() => setTimeout(() => setSpinning(false), 400))
        }
        // The side card's tab already says "Memory", so the header's first
        // place goes to the two ways of reading it, then how much there is.
        return h('div', { className: 'dsm-root' },
          h('div', { className: 'dsm-header' },
            h(ViewTabs, {
              label: t('view.label'),
              value: view,
              onChange: setView,
              views: [
                { key: 'notes', label: t('view.notes') },
                { key: 'activity', label: t('view.activity'), badge: changes > 0 ? String(changes) : null },
              ],
            }),
            h('span', { className: 'dsm-summary' }, data === null ? null : SCOPES.flatMap((scope, at) => [
              at === 0 ? null : h('span', { key: `${scope}-sep`, className: 'dsm-sep' }, '\u00b7'),
              h('span', { key: scope, className: 'dsm-count', 'data-tone': SCOPE_TONE[scope], title: t(`section.${scope}.hint`) },
                h('span', { className: 'dsm-count-n' }, String((data[scope] ?? []).length)),
                h('span', { className: 'dsm-count-word' }, t(`scope.${scope}`))),
            ])),
            h('button', { type: 'button', className: 'dsm-icon-button', title: t('new'), 'aria-label': t('new'), disabled: data === null,
              onClick: () => { setView('notes'); setQuery(''); setOpenId(null); setEditor({ scope: 'session', title: '', abstract: '', content: '', tags: [] }) } }, h(PlusIcon)),
            h('button', { type: 'button', className: 'dsm-icon-button', title: t('refresh'), 'aria-label': t('refresh'), 'data-spin': spinning ? 'true' : undefined, onClick: refresh }, h(RefreshIcon))),
          memory.error === null && actionError === null ? null : h('div', { className: 'dsm-banner', 'data-tone': 'danger', role: 'alert' },
            h('span', null, t('error.load', { message: actionError ?? memory.error })),
            actionError === null ? null : h('button', { type: 'button', className: 'dsm-icon-button', 'data-size': 'small', title: t('dismiss'), 'aria-label': t('dismiss'), onClick: () => setActionError(null) }, h(CloseIcon))),
          h('div', { className: 'dsm-body', 'data-pinned': data !== null ? 'true' : undefined, ref: bodyRef },
            data === null
              ? (memory.error === null ? h('div', { className: 'dsm-skeleton', role: 'status' }, [0, 1, 2].map(index => h('span', { key: index }))) : null)
              : view === 'notes'
                ? h(NotesView, { data, query, setQuery, openId, setOpenId, editor, setEditor, now, t, actions, onReveal: reveal, sessionId })
                : h(ActivityView, { data, now, t, onPick: pick })))
      }
    }

    // ---- styles -----------------------------------------------------------------

    // Everything all three cards share comes from the kit above. What follows is the
    // Memory card's own: the note cards, the editor, and the folders panel.
    const CSS = `${kitCss(KIT_CSS)}
/* Scope colours identify where notes live. Activity and warnings keep their host tones. */
.dsm-root{--dsm-ease:cubic-bezier(.22,1,.36,1);--dsm-brand:#087968;--dsm-session:#2867bc;--dsm-workspace:#087968;--dsm-global:#7950ad}
[data-ds-dark-theme] .dsm-root{--dsm-brand:#6edbc3;--dsm-session:#8cbcff;--dsm-workspace:#6edbc3;--dsm-global:#c8a6ff}
.dsm-root :is(.dsm-section,.dsm-card,.dsm-editor,.dsm-count,.dsm-id,.dsm-path)[data-tone="accent"]{--dsm-tone:var(--dsm-session)}
.dsm-root :is(.dsm-section,.dsm-card,.dsm-editor,.dsm-count,.dsm-id,.dsm-path)[data-tone="ok"]{--dsm-tone:var(--dsm-workspace)}
.dsm-root :is(.dsm-section,.dsm-card,.dsm-editor,.dsm-count,.dsm-id,.dsm-path)[data-tone="done"]{--dsm-tone:var(--dsm-global)}
.dsm-root :is(.dsm-section,.dsm-card,.dsm-editor,.dsm-count,.dsm-id,.dsm-path)[data-tone]{--dsm-tone-ink:color-mix(in srgb,var(--dsm-tone) 72%,var(--dsm-ink))}

/* the counts in the header: a number and a word per scope, the words dropped
   when the card is narrow (the colours and the order still say which is which) */
.dsm-summary{display:flex;align-items:baseline;justify-content:flex-end;gap:5px;min-width:0;overflow:hidden}
.dsm-summary .dsm-sep{color:var(--dsm-ink-3)}
.dsm-summary .dsm-count{display:inline-flex;align-items:baseline;gap:3px;white-space:nowrap;font-variant-numeric:tabular-nums}
.dsm-summary .dsm-count-n{font-weight:600}
/* the card itself is the container (dsm-box), so this is the card's own width */
@container dsm-box (max-width:440px){.dsm-summary .dsm-count-word{display:none}}
.dsm-tab-glyph{display:inline-flex;color:var(--dsm-logo,var(--dsm-brand,#247c73))}
[data-ds-dark-theme] .dsm-tab-glyph{color:var(--dsm-logo-dark,var(--dsm-brand,#73c6bb))}

/* notes: a search field, then one section per scope */
.dsm-notes{padding:16px var(--dsm-gutter) 12px}
.dsm-search{display:flex;align-items:center;gap:8px;height:34px;margin-bottom:16px;padding:0 10px;border:1px solid var(--dsm-l2);border-radius:var(--dsm-control-radius,8px);background:var(--dsm-layer);color:var(--dsm-ink-2)}
.dsm-search:focus-within{border-color:var(--dsm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsm-accent) 12%,transparent)}
.dsm-search input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:transparent;color:var(--dsm-ink);font:400 13px/20px var(--dsm-family)}
.dsm-search input::placeholder,.dsm-input::placeholder{color:var(--dsm-ink-3);opacity:1}
.dsm-nothing{margin-bottom:14px}
.dsm-section+.dsm-section{margin-top:22px}
.dsm-section-head{display:flex;align-items:center;gap:8px;min-height:28px}
.dsm-section-head .dsm-eyebrow{color:var(--dsm-ink);font-size:13px;font-weight:650}
.dsm-section-mark{display:inline-flex;padding:4px;border-radius:6px;background:color-mix(in srgb,var(--dsm-tone) 15%,transparent);color:var(--dsm-tone-ink)}
.dsm-section-count{margin-left:auto;font:var(--dsm-font-meta);font-variant-numeric:tabular-nums;color:var(--dsm-tone-ink);cursor:help}
.dsm-meter{height:3px;margin:6px 0 8px;border-radius:2px;background:var(--dsm-l1);overflow:hidden}
.dsm-meter span{display:block;height:100%;border-radius:2px;background:color-mix(in srgb,var(--dsm-tone) 90%,transparent)}

/* A note keeps its scope colour, with a pale fill and a stronger matching edge. */
.dsm-list{list-style:none;margin:0;padding:0;border:1px solid var(--dsm-l2);border-radius:var(--dsm-radius);background:var(--dsm-layer);box-shadow:var(--dsm-panel-shadow)}
.dsm-card{position:relative;transition:background-color 150ms var(--dsm-ease)}
.dsm-card:first-child{border-start-start-radius:var(--dsm-radius);border-start-end-radius:var(--dsm-radius)}
.dsm-card:last-child{border-end-start-radius:var(--dsm-radius);border-end-end-radius:var(--dsm-radius)}
.dsm-list>li+li{border-top:1px solid var(--dsm-l1)}

@media (hover:hover) and (pointer:fine){
  .dsm-card-main:hover{background:color-mix(in srgb,var(--dsm-tone) 5%,transparent)}
  .dsm-card-main:hover .dsm-card-chevron{color:var(--dsm-tone-ink)}
}
.dsm-card-main:active{background:color-mix(in srgb,var(--dsm-tone) 10%,transparent)}
.dsm-card[data-open="true"]{background:color-mix(in srgb,var(--dsm-tone) 4%,var(--dsm-layer))}
.dsm-card-main{display:flex;flex-direction:column;gap:4px;width:100%;padding:12px 13px;border:0;border-radius:inherit;background:transparent;text-align:left;cursor:pointer;transition:background-color var(--dsm-feedback) ease}
.dsm-card-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%;min-width:0}
.dsm-card-chevron{flex:none;margin-top:3px;color:var(--dsm-ink-3);transition:transform 165ms var(--dsm-ease),color 140ms var(--dsm-ease)}
.dsm-card[data-open="true"] .dsm-card-chevron{transform:rotate(180deg);color:var(--dsm-tone-ink)}
.dsm-card-top{display:flex;align-items:center;gap:7px;margin-top:2px;min-width:0}
.dsm-id{flex:none;display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:4px;background:color-mix(in srgb,var(--dsm-tone,var(--dsm-accent)) 9%,transparent);color:color-mix(in srgb,var(--dsm-tone,var(--dsm-accent)) 88%,var(--dsm-ink));font:600 12px/18px var(--dsm-mono)}
.dsm-id[data-dead="true"]{text-decoration:line-through;opacity:.55}
.dsm-card-title{color:var(--dsm-ink);font:650 14px/21px var(--dsm-family);overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.dsm-card[data-open="true"] .dsm-card-title{-webkit-line-clamp:unset;display:block}
.dsm-when{margin-left:auto;flex:none;font:var(--dsm-font-meta);font-variant-numeric:tabular-nums;color:var(--dsm-ink-3);white-space:nowrap}
/* The abstract uses type and spacing, not a second left rule, for hierarchy. */
.dsm-card-abstract{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;font:400 13px/21px var(--dsm-family);color:var(--dsm-ink-2)}
.dsm-card[data-open="true"] .dsm-card-abstract{-webkit-line-clamp:unset;display:block}
.dsm-card-deck{margin:0 0 12px}
.dsm-card-foot,.dsm-card-tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px}
.dsm-by{margin-left:auto;font:var(--dsm-font-meta);color:var(--dsm-ink-2)}
.dsm-card-open{margin:0 13px;padding:12px 0 14px;border-top:1px solid var(--dsm-l1)}
.dsm-card:not(:has(> .dsm-card-main:focus-visible)) > .dsm-card-open{animation:dsm-rise 170ms var(--dsm-ease-out) backwards}
.dsm-card-main:focus-visible .dsm-card-chevron{transition:none}
.dsm-body-text{font:var(--dsm-font-body);overflow-wrap:anywhere}
.dsm-body-text p{margin:0 0 8px;white-space:pre-wrap}
.dsm-body-text ul{margin:0 0 8px;padding-left:18px}
.dsm-body-text li{margin:2px 0}
.dsm-body-text code{padding:0 4px;border-radius:4px;background:var(--dsm-hover);font-family:var(--dsm-mono);font-size:12px}
.dsm-body-text pre{margin:0 0 8px;padding:10px;border:1px solid var(--dsm-l1);border-radius:var(--dsm-control-radius,8px);background:var(--dsm-base);font-family:var(--dsm-mono);font-size:12px;line-height:18px;white-space:pre-wrap}
.dsm-meta{display:flex;flex-direction:column;gap:3px;margin-top:12px;font:var(--dsm-font-meta);color:var(--dsm-ink-3);overflow-wrap:anywhere}
.dsm-actions{display:flex;flex-direction:column;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--dsm-l1)}
.dsm-actions-row{display:flex;flex-wrap:wrap;gap:6px}
.dsm-actions-row [data-kind="warning"]{margin-left:auto}
.dsm-move{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
.dsm-move-label{flex:none;font:var(--dsm-font-meta);color:var(--dsm-ink-2)}
.dsm-move .dsm-segment,.dsm-editor .dsm-segment{min-width:0;max-width:100%;flex-wrap:wrap;border-radius:var(--dsm-control-radius,8px)}
.dsm-move .dsm-segment button,.dsm-editor .dsm-segment button{min-height:30px;border-radius:var(--dsm-control-radius,8px)}
.dsm-move .dsm-segment button[aria-pressed="true"],.dsm-editor .dsm-segment button[aria-pressed="true"]{background:color-mix(in srgb,var(--dsm-tone) 9%,var(--dsm-base));color:var(--dsm-tone-ink)}
.dsm-card-open .dsm-button,.dsm-editor-actions .dsm-button{min-height:32px;border-radius:var(--dsm-control-radius,8px)}
.dsm-confirm{display:flex;flex-direction:column;gap:10px;margin-top:12px;padding:12px;border-radius:var(--dsm-radius,10px);background:color-mix(in srgb,var(--dsm-danger) 7%,transparent);color:var(--dsm-danger)}
.dsm-confirm-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;color:var(--dsm-ink)}
.dsm-error{margin:6px 0 0;color:var(--dsm-danger);overflow-wrap:anywhere}

/* The editor follows its scope; keyboard and input focus retain the host accent. */
.dsm-new{margin-bottom:18px}
.dsm-editor-slot{list-style:none;padding:8px}
.dsm-editor{display:flex;flex-direction:column;gap:12px;padding:14px;border:1px solid color-mix(in srgb,var(--dsm-tone) 32%,var(--dsm-l2));border-radius:var(--dsm-radius,10px);background:color-mix(in srgb,var(--dsm-tone) 2%,var(--dsm-layer));animation:dsm-rise 165ms var(--dsm-ease) backwards}
.dsm-editor-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.dsm-editor-title{font:var(--dsm-font-strong)}
.dsm-field{display:flex;flex-direction:column;gap:5px}
.dsm-field-label{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px;color:var(--dsm-ink-2)}
.dsm-counter{font:var(--dsm-font-meta);line-height:20px;font-variant-numeric:tabular-nums;color:var(--dsm-ink-3)}
.dsm-counter[data-over="true"]{color:var(--dsm-danger)}
.dsm-input{width:100%;min-height:34px;padding:6px 10px;border:1px solid var(--dsm-l2);border-radius:var(--dsm-control-radius,8px);background:var(--dsm-base);font:400 13px/20px var(--dsm-family);outline:0}
.dsm-input:focus{border-color:var(--dsm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsm-accent) 12%,transparent)}
.dsm-area{resize:vertical;min-height:94px}
.dsm-area-short{min-height:54px}
.dsm-editor-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}
.dsm-editor-hint{margin-right:auto}

/* activity: what a row names */
.dsm-filtered{margin:16px var(--dsm-gutter)}
.dsm-tl-text .dsm-id{vertical-align:1px}
.dsm-tl-note{color:var(--dsm-ink);overflow-wrap:anywhere}
.dsm-tl-note[role="button"]{cursor:pointer}
.dsm-tl-note[role="button"]:hover .dsm-tl-title{text-decoration:underline;text-underline-offset:2px}
.dsm-tl-title{font-weight:600}
.dsm-tl-note[data-dead="true"]{color:var(--dsm-ink-3)}
.dsm-tl-note[data-dead="true"] .dsm-tl-title{font-weight:400;text-decoration:line-through;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent)}
.dsm-tl-more{font:var(--dsm-font-meta);line-height:20px;color:var(--dsm-ink-3)}
.dsm-timeline>li[data-actor="user"] .dsm-tl-name{color:var(--dsm-ink)}
/* A name is a session title now, so it can be long: wrap it instead of pushing
   the sentence after it off the row. */
.dsm-tl-name{overflow-wrap:anywhere}
.dsm-root .dsm-tile:not([data-off="true"]){background:var(--dsm-surface);border-color:var(--dsm-l2)}
@media (hover:hover){.dsm-root .dsm-tile:not([data-off="true"]):hover{background:color-mix(in srgb,var(--dsm-tone) 7%,var(--dsm-base))}}

/* the folders memory lives in, pinned under the notes */
/* Preserve the notes/editor area in short panes; only folder rows scroll. */
.dsm-folders{flex:0 1 auto;display:flex;flex-direction:column;min-height:41px;max-height:45%;overflow:hidden;padding:0 var(--dsm-gutter);border-top:1px solid var(--dsm-l1);background:var(--dsm-surface,var(--dsm-base))}
.dsm-folders-head{flex:none;display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:6px 0;border:0;border-radius:var(--dsm-control-radius,8px);background:transparent;color:var(--dsm-ink-2);text-align:left;cursor:pointer}
.dsm-folders-head:hover{color:var(--dsm-ink)}
.dsm-folders-head svg:last-child{margin-left:auto;color:var(--dsm-ink-3);transform:rotate(-90deg);transition:transform 150ms var(--dsm-ease-out)}
.dsm-folders[data-open="true"] .dsm-folders-head svg:last-child{transform:none}
.dsm-paths{display:flex;flex-direction:column;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding-bottom:8px}
.dsm-path{flex:none;display:flex;align-items:center;gap:6px;min-width:0;min-height:38px;padding:3px 0;border-top:1px solid var(--dsm-l1)}
.dsm-path-label{flex:none;display:flex;align-items:center;width:78px}
.dsm-path-word{display:inline-flex;align-items:center;min-height:20px;min-width:0;max-width:100%;padding:1px 6px;border-radius:4px;background:color-mix(in srgb,var(--dsm-tone,var(--dsm-ink-3)) 9%,transparent);color:color-mix(in srgb,var(--dsm-tone,var(--dsm-ink-2)) 88%,var(--dsm-ink));font:600 12px/18px var(--dsm-family);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsm-path .dsm-icon-button{width:30px;height:30px;border-radius:var(--dsm-control-radius,8px)}
.dsm-path-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left;font:400 12px/18px var(--dsm-mono);color:var(--dsm-ink-2)}
.dsm-path-value[data-missing="true"]{font-family:var(--dsm-family);font-style:italic;color:var(--dsm-ink-3)}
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
        localeReader = () => ctx.locale.getLocale?.()?.active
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
