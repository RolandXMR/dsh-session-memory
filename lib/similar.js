/**
 * A small, dependency-free likeness test between notes, used to keep the
 * store from filling with restatements of one fact (Mem0's lesson: decide
 * between add, update, and nothing before writing).
 *
 * Latin text splits into lowercase words; Chinese, Japanese, and Korean text
 * into overlapping character pairs, since it has no spaces between words.
 *
 * @module dsh-session-memory/similar
 */

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/u
const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'be', 'it', 'this', 'that', 'with', 'as', 'at', 'by'])

/** The token set of a text. */
export function tokens(text) {
  const out = new Set()
  const source = String(text ?? '').toLowerCase()
  for (const word of source.match(/[a-z0-9_]+(?:[.\-/][a-z0-9_]+)*/gu) ?? []) {
    if (word.length > 1 && !STOP.has(word)) out.add(word)
  }
  const chars = [...source].filter(char => CJK.test(char))
  for (let index = 0; index + 1 < chars.length; index += 1) out.add(chars[index] + chars[index + 1])
  if (chars.length === 1) out.add(chars[0])
  return out
}

/** Jaccard overlap of two token sets, 0..1. */
export function overlap(left, right) {
  if (left.size === 0 || right.size === 0) return 0
  let shared = 0
  for (const token of left) if (right.has(token)) shared += 1
  return shared / (left.size + right.size - shared)
}

/** A title folded for equality: case, spacing, and trailing punctuation ignored. */
export function foldTitle(title) {
  return String(title ?? '').toLowerCase().replace(/[\s\p{P}]+/gu, ' ').trim()
}

/** What a note says, as one string: its title, its abstract, and its body. */
function words(note) {
  return `${note.title ?? ''}\n${note.abstract ?? ''}\n${note.content ?? ''}\n${(note.tags ?? []).join(' ')}`
}

/**
 * Notes that look like the candidate, best first.
 * @param {{title: string, abstract?: string, content: string}} candidate
 * @param {Array<{id: string, title: string, abstract?: string, content: string}>} notes
 * @param {number} threshold - minimum overlap, 0..1.
 */
export function similarNotes(candidate, notes, threshold = 0.5) {
  const mine = tokens(words(candidate))
  const scored = []
  for (const note of notes) {
    const score = overlap(mine, tokens(words(note)))
    if (score >= threshold) scored.push({ note, score })
  }
  return scored.sort((a, b) => b.score - a.score)
}

/**
 * Rank notes for a search query: title hits count double, and every query
 * token must appear somewhere for a note to match at all when the query has
 * at most three tokens (a short query is a lookup, a long one a description).
 */
export function searchNotes(query, notes) {
  const wanted = tokens(query)
  const needle = String(query ?? '').trim().toLowerCase()
  if (wanted.size === 0 && needle === '') return notes
  const ranked = []
  for (const note of notes) {
    const title = tokens(note.title)
    const all = tokens(words(note))
    let score = 0
    let hits = 0
    for (const token of wanted) {
      if (title.has(token)) score += 2
      if (all.has(token)) { score += 1; hits += 1 }
    }
    const haystack = words(note).toLowerCase()
    if (needle !== '' && haystack.includes(needle)) score += 3
    const enough = wanted.size <= 3 ? hits === wanted.size : hits >= Math.ceil(wanted.size / 3)
    if (score > 0 && (enough || haystack.includes(needle))) ranked.push({ note, score })
  }
  return ranked.sort((a, b) => b.score - a.score).map(entry => entry.note)
}
