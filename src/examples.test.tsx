import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import ExamplesSection from './components/ExamplesSection.tsx'
import BoardScreen from './components/BoardScreen.tsx'
import pageCss from './index.css?inline'
import { examples, nextExampleIndex, ON_THE_SCREEN } from './examples.ts'
import { keepsCurrentExample, showExample, showUpload } from './preview.ts'
import { screenFor } from './screens.ts'
import {
  EMPTY_MESSAGE,
  ERROR_UNSUPPORTED_TYPE,
  OPENING_MESSAGE,
  type ViewportState,
} from './components/viewportState.ts'

function imageFile(name: string, type: string) {
  return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type })
}

function renderPair(selectedId: string | null, state: ViewportState) {
  return renderToStaticMarkup(
    <>
      <BoardScreen screen={screenFor('1.9')} state={state} />
      <ExamplesSection
        selectedId={selectedId}
        statusFor={(id) => (id === selectedId ? 'selected' : null)}
        onSelect={() => {}}
      />
    </>,
  )
}

/** Loads instantly, like a picture that opens. */
class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 170
  naturalHeight = 320
  #src = ''
  set src(value: string) {
    this.#src = value
    queueMicrotask(() => this.onload?.())
  }
  get src() {
    return this.#src
  }
}

describe('examples and uploads', () => {
  beforeEach(() => {
    vi.stubGlobal('Image', FakeImage)
    vi.spyOn(URL, 'revokeObjectURL')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('clears the example when a file is chosen and replaces an upload when the example is selected', async () => {
    const published: Array<{ selectedId: string | null; state: ViewportState }> = []
    const publish = (selectedId: string | null, state: ViewportState) => {
      published.push({ selectedId, state })
    }

    await showExample('callout', null, publish)
    const uploadUrl = await showUpload(imageFile('photo.png', 'image/png'), null, publish)

    expect(uploadUrl).toMatch(/^blob:/)
    expect(published.at(-2)).toEqual({ selectedId: null, state: { status: 'opening' } })
    expect(published.at(-1)).toEqual({
      selectedId: null,
      state: { status: 'content', src: uploadUrl },
    })

    const opened = renderPair(null, { status: 'opening' })
    expect(opened).toContain(OPENING_MESSAGE)
    expect(opened).not.toContain(ON_THE_SCREEN)

    await showExample('callout', uploadUrl, publish)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(uploadUrl)
    expect(published.at(-1)).toEqual({
      selectedId: 'callout',
      state: { status: 'layout', layout: 'callout' },
    })
    expect(keepsCurrentExample('callout', published.at(-1)!.state, 'callout')).toBe(true)
    expect(keepsCurrentExample('callout', published.at(-1)!.state, 'digital-clock')).toBe(false)

    await showUpload(new File(['notes'], 'notes.txt', { type: 'text/plain' }), null, publish)
    expect(published.at(-2)).toEqual({ selectedId: null, state: { status: 'opening' } })
    expect(published.at(-1)).toEqual({
      selectedId: null,
      state: { status: 'error', message: ERROR_UNSUPPORTED_TYPE, interior: 'empty' },
    })
    if (uploadUrl) URL.revokeObjectURL(uploadUrl)
  })

  it('renders the example rows, none picked, above Try your own', () => {
    const html = renderToStaticMarkup(<App />)
    expect(html.indexOf('>Examples</h2>')).toBeLessThan(html.indexOf('>Try your own</h2>'))
    expect(html).toContain('role="radiogroup"')
    expect(html).toContain('aria-labelledby="examples-heading"')
    expect(html).toContain('role="radio"')
    expect(html).toContain('aria-checked="false"')
    expect(html).toContain('tabindex="0"')
    for (const example of examples) {
      expect(html).toContain(example.title)
      expect(html).toContain(example.description)
    }
    expect(html).toContain('width="64"')
    expect(html).toContain('height="48"')
    expect(html).toContain('alt=""')
    expect(html).not.toContain(ON_THE_SCREEN)
    expect(html).toContain(EMPTY_MESSAGE)

    expect(nextExampleIndex(0, 'ArrowDown', 1)).toBe(0)
    expect(nextExampleIndex(0, 'ArrowRight', 1)).toBe(0)
    expect(nextExampleIndex(0, 'ArrowUp', 1)).toBe(0)
    expect(nextExampleIndex(0, 'ArrowLeft', 1)).toBe(0)
    expect(nextExampleIndex(0, 'Enter', 1)).toBeNull()
    expect(nextExampleIndex(0, ' ', 1)).toBeNull()
    expect(nextExampleIndex(0, 'ArrowUp', 4)).toBe(3)
    expect(nextExampleIndex(1, 'ArrowDown', 4)).toBe(2)

    expect(pageCss).toContain('.example-thumb')
    expect(pageCss).toContain('width: 64px')
    expect(pageCss).toContain('height: 48px')
    expect(pageCss).toContain('border-radius: 4px')
    expect(pageCss).toContain('object-fit: cover')
    expect(pageCss).toContain('-webkit-line-clamp: 2')
    expect(pageCss).toContain('outline: 2px solid #0f766e')
    expect(pageCss).toContain('outline-offset: 2px')
    expect(pageCss).toContain('width: 3px')
  })
})
