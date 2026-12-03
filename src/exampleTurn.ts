import { useSyncExternalStore } from 'react'
import type { ClockTurn } from './clock/clockCore.ts'
import type { Size } from './crop.ts'

/**
 * How the screen stands for the Pictures page's examples (the digital clock and the callout):
 * 0 upright, 1 sideways with its pins on the right, 2 upside down, 3 pins on the left. Both are
 * laid out for it and turned onto the screen, so they read the right way up.
 */
const KEY = 'esper-magician:example-turn'

function read(): ClockTurn {
  try {
    const raw = Number(localStorage.getItem(KEY) ?? 0)
    return Number.isInteger(raw) ? ((raw & 3) as ClockTurn) : 0
  } catch {
    return 0
  }
}

let turn: ClockTurn | null = null
const listeners = new Set<() => void>()

export function exampleTurn(): ClockTurn {
  turn ??= read()
  return turn
}

export function setExampleTurn(next: ClockTurn) {
  turn = next
  try {
    localStorage.setItem(KEY, String(next))
  } catch {
    // Storage off: it lasts until the page reloads.
  }
  listeners.forEach((listener) => listener())
}

/** For tests: read it from storage again. */
export function resetExampleTurn() {
  turn = null
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useExampleTurn(): ClockTurn {
  return useSyncExternalStore(subscribe, exampleTurn, exampleTurn)
}

/** The screen as the person reads it: wider than tall when it's on its side. */
export function turnedSize(size: Size, by: number): Size {
  return by & 1 ? { width: size.height, height: size.width } : size
}
