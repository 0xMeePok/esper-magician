import { useState } from 'react'

/** The screen's backlight, in percent, as the Text page's designs set it. */
export const BRIGHTNESS = { min: 10, max: 100, step: 5 } as const

function clamp(value: number): number {
  return Math.round(Math.min(BRIGHTNESS.max, Math.max(BRIGHTNESS.min, value)))
}

function keyFor(page: string): string {
  return `kybernetics:brightness:${page}`
}

function read(page: string): number {
  try {
    const raw = Number(localStorage.getItem(keyFor(page)) ?? BRIGHTNESS.max)
    return Number.isFinite(raw) ? clamp(raw) : BRIGHTNESS.max
  } catch {
    return BRIGHTNESS.max
  }
}

/** A page's brightness for what it sends, kept for next time. */
export function useBrightness(page: string): [number, (value: number) => void] {
  const [value, setValue] = useState(() => read(page))
  function set(next: number) {
    const clamped = clamp(next)
    setValue(clamped)
    try {
      localStorage.setItem(keyFor(page), String(clamped))
    } catch {
      // Storage off: it lasts until the page reloads.
    }
  }
  return [value, set]
}

/** How a preview looks at that brightness. */
export function dimmed(brightness: number): { filter?: string } {
  return brightness < BRIGHTNESS.max ? { filter: `brightness(${brightness / 100})` } : {}
}
