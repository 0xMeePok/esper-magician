// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { BOARD_STORAGE_KEY } from './boards.ts'
import { CROP_DISABLED_HELPER } from './cropCopy.ts'
import { FLASH_COPY } from './flash/copy.ts'
import { browserDriver, setFlashDriver } from './flash/useFlash.ts'
import { SCREENS_EMPTY_HELPER, EMPTY_HELPER, EMPTY_HELPER_WITH_UPLOADS } from './components/viewportState.ts'

class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 400
  naturalHeight = 600
  #src = ''
  set src(value: string) {
    this.#src = value
    queueMicrotask(() => this.onload?.())
  }
  get src() {
    return this.#src
  }
}

let root: Root | null = null

beforeEach(() => {
  document.body.innerHTML = ''
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  localStorage.setItem(BOARD_STORAGE_KEY, 'devkit-30')
  window.history.replaceState(null, '', '/screens')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('Image', FakeImage)
  setFlashDriver({ ...browserDriver, hasWebSerial: () => true })
})

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  setFlashDriver()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

async function settle(ms = 50) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root?.render(<App />))
  await settle()
  return container
}

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('missing element')
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await settle()
}

function tab(container: ParentNode, label: string) {
  return [...container.querySelectorAll('a.site-nav__link')].find((node) => node.textContent === label)
}

function sendButton() {
  return [...document.querySelectorAll('button')].find((element) => element.textContent === FLASH_COPY.sendUsb)
}

function previewLabel(container: ParentNode) {
  return container.querySelector('.viewport canvas.example-canvas')?.getAttribute('aria-label') ?? ''
}

function previewState(container: ParentNode) {
  return container.querySelector('.viewport')?.getAttribute('data-state')
}

describe('picked picture or screen across tabs', () => {
  it('keeps the Callout and an upload when switching between Screens and Pictures', async () => {
    const container = await mount()
    expect(container.textContent).toContain(SCREENS_EMPTY_HELPER)
    expect(container.textContent).toContain(FLASH_COPY.nothingScreen)
    expect(sendButton()?.getAttribute('aria-disabled')).toBe('true')

    const callout = [...container.querySelectorAll('[role="radio"]')].find((row) => row.textContent?.includes('Callout'))
    await click(callout)

    expect(previewLabel(container).startsWith('Callout:')).toBe(true)
    expect(container.textContent).not.toContain(FLASH_COPY.nothingScreen)
    expect(container.textContent).not.toContain(SCREENS_EMPTY_HELPER)
    expect(sendButton()?.getAttribute('aria-disabled')).toBeNull()
    expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toContain('Callout')

    await click(tab(container, 'Pictures'))
    expect(window.location.pathname).toBe('/')
    expect(previewLabel(container).startsWith('Callout:')).toBe(true)
    expect(container.textContent).not.toContain(FLASH_COPY.nothing)
    expect(sendButton()?.getAttribute('aria-disabled')).toBeNull()
    expect(container.querySelector('#examples-heading')).toBeNull()
    expect(container.textContent).toContain('Try your own')
    expect(container.querySelector('.button-crop')?.getAttribute('aria-disabled')).toBe('true')
    expect(container.textContent).toContain(CROP_DISABLED_HELPER)

    await click(tab(container, 'Screens'))
    expect(window.location.pathname).toBe('/screens')
    expect(previewLabel(container).startsWith('Callout:')).toBe(true)
    expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toContain('Callout')
    expect(sendButton()?.getAttribute('aria-disabled')).toBeNull()
    expect(container.querySelector('input[accept*="gif"]')).toBeNull()
    expect(container.querySelector('.button-crop')).toBeNull()
    expect(container.textContent).not.toContain('My uploads')

    await click(tab(container, 'Pictures'))
    const input = container.querySelector('input[type="file"]')
    if (!(input instanceof HTMLInputElement)) throw new Error('missing file input')
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File([new Uint8Array(500)], 'cat.png', { type: 'image/png' })],
    })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle(80)

    const picked = container.querySelector('.upload-tile[aria-pressed="true"]')
    expect(picked?.getAttribute('aria-label')).toContain('cat.png')
    expect(previewState(container)).toBe('content')
    expect(previewLabel(container)).toBe('')
    expect(container.textContent).not.toContain(FLASH_COPY.nothing)
    expect(container.textContent).not.toContain(EMPTY_HELPER)
    expect(sendButton()?.getAttribute('aria-disabled')).toBeNull()
    expect(container.querySelector('.button-crop')?.getAttribute('aria-disabled')).toBeNull()

    await click(tab(container, 'Screens'))
    expect(previewState(container)).toBe('content')
    expect(previewLabel(container)).toBe('')
    expect(container.querySelector('[role="radio"][aria-checked="true"]')).toBeNull()
    expect(container.textContent).not.toContain(FLASH_COPY.nothingScreen)
    expect(container.textContent).not.toContain(SCREENS_EMPTY_HELPER)
    expect(sendButton()?.getAttribute('aria-disabled')).toBeNull()
    expect(container.querySelector('input[type="file"]')).toBeNull()
    expect(container.querySelector('.button-crop')).toBeNull()
    expect(container.querySelector('#my-uploads-heading')).toBeNull()

    await click(tab(container, 'Pictures'))
    expect(container.querySelector('.upload-tile[aria-pressed="true"]')?.getAttribute('aria-label')).toContain('cat.png')
    expect(previewState(container)).toBe('content')
    expect(container.textContent).toContain('My uploads')
    expect(container.textContent).not.toContain(EMPTY_HELPER_WITH_UPLOADS)
    expect(sendButton()?.getAttribute('aria-disabled')).toBeNull()
    expect(container.querySelector('#examples-heading')).toBeNull()
  })
})
