import { clampCount, DRINKS, PLACES, type Place, type Turn } from './shotsCore.ts'

/** The Shots page's count and look, kept in this browser between visits. */
const COUNT_KEY = 'esper-magician:shots-count'
const LOOK_KEY = 'esper-magician:shots-look'

export function readCount(): number {
  try {
    return clampCount(Number(localStorage.getItem(COUNT_KEY) ?? 0))
  } catch {
    return 0
  }
}

export function keepCount(count: number) {
  try {
    localStorage.setItem(COUNT_KEY, String(count))
  } catch {
    // Storage off: the count lasts until the page reloads.
  }
}

/** What it pours, which way up the screen stands, and where it goes (which says which tilts count). */
export type Look = { drink: number; turn: Turn; place: Place }

export function readLook(): Look {
  try {
    const raw = JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}') as Partial<Look>
    const drink = Number.isInteger(raw.drink) && raw.drink! >= 0 && raw.drink! < DRINKS.length ? raw.drink! : 0
    const turn = Number.isInteger(raw.turn) ? ((raw.turn! & 3) as Turn) : 0
    const place = Number.isInteger(raw.place) && raw.place! >= 0 && raw.place! < PLACES.length ? raw.place! : 0
    return { drink, turn, place }
  } catch {
    return { drink: 0, turn: 0, place: 0 }
  }
}

export function keepLook(look: Look) {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look))
  } catch {
    // Storage off: the look lasts until the page reloads.
  }
}
