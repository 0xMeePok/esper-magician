import { useSyncExternalStore } from 'react'
import type { HubMe, LinkedBoard } from './hubLines.ts'

/**
 * What this site last heard from the board plugged in and the boards it added, kept so every page
 * can offer them as places to send to, even before the board is plugged in again.
 */
export type Linked = { me: HubMe | null; children: LinkedBoard[] }

/** Where sends go: this board over USB, one linked board (its MAC), or every linked board. */
export type SendTarget = 'self' | 'children' | string

const LINKED_KEY = 'esper-magician:linked'
const TARGET_KEY = 'esper-magician:send-to'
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
    return localStorage.getItem(TARGET_KEY) ?? 'self'
  } catch {
    return 'self'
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
  if (current !== 'self' && current !== 'children' && !next.children.some((child) => child.mac === current)) setSendTarget('self')
  else if (current === 'children' && next.children.length === 0) setSendTarget('self')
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
  target = next
  try {
    localStorage.setItem(TARGET_KEY, next)
  } catch {
    // Storage off: the choice lasts until the page reloads.
  }
  notify()
}

export function useSendTarget(): SendTarget {
  return useSyncExternalStore(subscribe, sendTargetNow, () => 'self')
}

/** For tests: forget everything. */
export function resetLinked() {
  linked = null
  target = null
  notify()
}

/** The boards a send to `to` goes to by radio, or null when it goes to this board over USB. */
export function targetBoards(to: SendTarget, state: Linked): LinkedBoard[] | null {
  if (to === 'self') return null
  if (to === 'children') return state.children
  const one = state.children.find((child) => child.mac === to)
  return one ? [one] : null
}

/** How the site names a send's destination. */
export function targetName(to: SendTarget, state: Linked): string {
  if (to === 'self') return 'this board'
  if (to === 'children') return 'every linked board'
  return state.children.find((child) => child.mac === to)?.name ?? 'that board'
}
