import { useSyncExternalStore } from 'react'
import type { Size } from './crop.ts'

/**
 * The Callout example: a name and a short description, typed on the Pictures page. It goes on the
 * screen as a still picture, drawn here so the preview and what is sent match.
 */
export type CalloutText = { name: string; description: string }

export const CALLOUT_DEFAULT: CalloutText = { name: 'Alex', description: 'Host tonight. Ask me about the specials.' }
export const CALLOUT_LIMITS = { name: 28, description: 120 } as const

const KEY = 'esper-magician:callout'

function read(): CalloutText {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CalloutText> | null
    if (!raw) return CALLOUT_DEFAULT
    return {
      name: typeof raw.name === 'string' ? raw.name.slice(0, CALLOUT_LIMITS.name) : CALLOUT_DEFAULT.name,
      description: typeof raw.description === 'string' ? raw.description.slice(0, CALLOUT_LIMITS.description) : CALLOUT_DEFAULT.description,
    }
  } catch {
    return CALLOUT_DEFAULT
  }
}

let current: CalloutText | null = null
const listeners = new Set<() => void>()

export function calloutText(): CalloutText {
  current ??= read()
  return current
}

export function setCalloutText(next: CalloutText) {
  current = { name: next.name.slice(0, CALLOUT_LIMITS.name), description: next.description.slice(0, CALLOUT_LIMITS.description) }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // Storage off: the text lasts until the page reloads.
  }
  listeners.forEach((listener) => listener())
}

/** For tests: forget what was typed. */
export function resetCalloutText() {
  current = null
  listeners.forEach((listener) => listener())
}

export function useCalloutText(): CalloutText {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    calloutText,
    calloutText,
  )
}

/** Changes whenever what the screen would show does, so "On the screen" can tell. */
export function calloutVersion(text: CalloutText = calloutText()): string {
  return `${text.name}\n${text.description}`
}

// ---- Drawing ----

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const BACKGROUND = '#eff6ff'
const ACCENT = '#0f766e'
const NAME = '#111111'
const DESCRIPTION = '#4a4a4a'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Breaks text into lines no wider than `width`, splitting words too long for a line. */
function wrap(context: Context, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ''
  const push = (next: string) => {
    if (lines.length < maxLines) lines.push(next)
  }
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word
    if (context.measureText(candidate).width <= width) {
      line = candidate
      continue
    }
    if (line) push(line)
    line = ''
    let rest = word
    while (context.measureText(rest).width > width && rest.length > 1) {
      let cut = rest.length - 1
      while (cut > 1 && context.measureText(rest.slice(0, cut)).width > width) cut--
      push(rest.slice(0, cut))
      rest = rest.slice(cut)
    }
    line = rest
  }
  if (line) push(line)
  return lines
}

/** Draws the callout at the screen's size: a badge with the first letter, the name, then the description. */
export function drawCallout(context: Context, size: Size, text: CalloutText) {
  const padding = 16
  const width = size.width - padding * 2
  context.fillStyle = BACKGROUND
  context.fillRect(0, 0, size.width, size.height)
  context.textAlign = 'center'
  context.textBaseline = 'middle'

  const nameSize = 24
  const nameLine = 30
  const descriptionSize = 16
  const descriptionLine = 22
  const badge = 64
  context.font = `700 ${nameSize}px ${FONT}`
  const names = wrap(context, text.name || ' ', width, 2)
  context.font = `400 ${descriptionSize}px ${FONT}`
  const descriptions = wrap(context, text.description, width, 6)
  const total = badge + 16 + names.length * nameLine + 12 + 4 + 12 + descriptions.length * descriptionLine
  let top = Math.max(padding, Math.round((size.height - total) / 2))
  const centre = size.width / 2

  // The badge: the name's first letter on the accent colour.
  context.fillStyle = ACCENT
  context.beginPath()
  context.arc(centre, top + badge / 2, badge / 2, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#ffffff'
  context.font = `700 30px ${FONT}`
  context.fillText((text.name.trim()[0] ?? '?').toUpperCase(), centre, top + badge / 2 + 1)
  top += badge + 16

  context.fillStyle = NAME
  context.font = `700 ${nameSize}px ${FONT}`
  for (const line of names) {
    context.fillText(line, centre, top + nameLine / 2)
    top += nameLine
  }
  top += 12
  context.fillStyle = ACCENT
  context.fillRect(centre - 20, top, 40, 4)
  top += 4 + 12

  context.fillStyle = DESCRIPTION
  context.font = `400 ${descriptionSize}px ${FONT}`
  for (const line of descriptions) {
    context.fillText(line, centre, top + descriptionLine / 2)
    top += descriptionLine
  }
}

/** The callout as a PNG at the screen's size, to be sent like any other still. */
export async function calloutPicture(size: Size, text: CalloutText = calloutText()): Promise<Blob> {
  const canvas = new OffscreenCanvas(size.width, size.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No 2D canvas in this browser.')
  drawCallout(context, size, text)
  return canvas.convertToBlob({ type: 'image/png' })
}
