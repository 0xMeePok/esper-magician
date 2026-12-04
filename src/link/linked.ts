import { useSyncExternalStore } from 'react'
import type { HubMe, LinkedBoard } from './hubLines.ts'

/**
 * What this site last heard from the board plugged in and the boards it added, kept so every page
 * can offer them as places to send to, even before the board is plugged in again.
 */
export type Linked = { me: HubMe | null; children: LinkedBoard[] }

/**
 * Where sends go: any of this board over USB ('self') and the boards it added (their MACs). Never
 * empty.
 */
export type SendTarget = readonly string[]

export const SELF = 'self'
const ONLY_SELF: SendTarget = [SELF]

const LINKED_KEY = 'kybernetics:linked'
const TARGET_KEY = 'kybernetics:send-to'
const EMPTY: Linked = { me: null, children: [] }

function readLinked(): Linked {
  try {
    const raw = JSON.parse(localStorage.getItem(LINKED_KEY) ?? 'null') as Partial<Linked> | null
    if (!raw || !Array.isArray(raw.children)) return EMPTY
    return { me: raw.me ?? null, children: raw.children.filter((child) => typeof child?.mac === 'string') }
  } catch {
    return EMPTY
  }
}

function readTarget(): SendTarget {
  try {
    const raw = localStorage.getItem(TARGET_KEY)
    if (!raw) return ONLY_SELF
    // Before several could be picked: one of 'self', 'children' (every linked board) or a MAC.
    if (raw === 'children') return linkedNow().children.map((child) => child.mac)
    if (!raw.startsWith('[')) return [raw]
    const list = (JSON.parse(raw) as unknown[]).filter((item): item is string => typeof item === 'string')
    return list.length ? list : ONLY_SELF
  } catch {
    return ONLY_SELF
  }
}

let linked: Linked | null = null
let target: SendTarget | null = null
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function linkedNow(): Linked {
  linked ??= readLinked()
  return linked
}

export function setLinked(next: Linked) {
  linked = next
  try {
    localStorage.setItem(LINKED_KEY, JSON.stringify(next))
  } catch {
    // Storage off: the list lasts until the page reloads.
  }
  // A board that went away can't be sent to.
  const current = sendTargetNow()
  const kept = current.filter((item) => item === SELF || next.children.some((child) => child.mac === item))
  if (kept.length !== current.length) setSendTarget(kept)
  else notify()
}

/** After a send: what the board shows now, without asking the hub again. */
export function updateLinkedBoard(mac: string, patch: Partial<LinkedBoard>) {
  const now = linkedNow()
  setLinked({ ...now, children: now.children.map((child) => (child.mac === mac ? { ...child, ...patch } : child)) })
}

export function useLinked(): Linked {
  return useSyncExternalStore(subscribe, linkedNow, () => EMPTY)
}

export function sendTargetNow(): SendTarget {
  target ??= readTarget()
  return target
}

export function setSendTarget(next: SendTarget) {
  target = next.length ? [...new Set(next)] : ONLY_SELF
  try {
    localStorage.setItem(TARGET_KEY, JSON.stringify(target))
  } catch {
    // Storage off: the choice lasts until the page reloads.
  }
  notify()
}

/** Ticks or unticks one place to send to (SELF or a MAC). The last one stays ticked. */
export function toggleSendTarget(item: string) {
  const current = sendTargetNow()
  if (!current.includes(item)) setSendTarget([...current, item])
  else if (current.length > 1) setSendTarget(current.filter((other) => other !== item))
}

export function useSendTarget(): SendTarget {
  return useSyncExternalStore(subscribe, sendTargetNow, () => ONLY_SELF)
}

/** For tests: forget everything. */
export function resetLinked() {
  linked = null
  target = null
  notify()
}

/** The boards a send to `to` goes to by radio (in the order they were added), or null for none. */
export function targetBoards(to: SendTarget, state: Linked): LinkedBoard[] | null {
  const boards = state.children.filter((child) => to.includes(child.mac))
  return boards.length ? boards : null
}

/** Whether a send to `to` goes to this board over USB too. */
export function targetsSelf(to: SendTarget, state: Linked): boolean {
  return to.includes(SELF) || targetBoards(to, state) === null
}

/** How the site names a send's destination: "this board", "Bar left and Door", "4 boards". */
export function targetName(to: SendTarget, state: Linked): string {
  const names = [...(targetsSelf(to, state) ? ['this board'] : []), ...(targetBoards(to, state) ?? []).map((child) => child.name)]
  if (names.length > 2) return `${names.length} boards`
  return names.join(' and ')
}
