// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { BOARD_STORAGE_KEY } from './boards.ts'
import { FLASH_COPY } from './flash/copy.ts'
import { readMediaHeader } from './flash/mediaImage.ts'
import { browserDriver, setFlashDriver, type FlashDriver } from './flash/useFlash.ts'
import { BAR, DOOR, FakeHub, HUB } from './link/fakeHub.ts'
import { resetLinked, setLinked, setSendTarget } from './link/linked.ts'
import { parseShots } from './shots/shotsCore.ts'
import { MEDIA_HEADER_BYTES } from './flashLayout.ts'

const PORT = { getInfo: () => ({ usbVendorId: 0x1a86 }) } as unknown as SerialPort

let root: Root | null = null
let hub: FakeHub
let opened: number
let usbWritten: boolean

/** The board plugged in over USB, as a hub: its lines come back as its serial output. */
function fakeDriver(): FlashDriver {
  return {
    ...browserDriver,
    hasWebSerial: () => true,
    choosePort: async () => PORT,
    writeOverUsb: async () => {
      usbWritten = true
    },
    openImprov: async (_port, options) => {
      opened++
      const encoder = new TextEncoder()
      hub = new FakeHub((line) => options.onText?.(encoder.encode(`${line}\n`)))
      Object.assign(hub, hubSetup)
      return {
        restart: async () => {},
        waitForPlayer: async () => [],
        joinWifi: async () => [],
        close: async () => {},
        sendLine: (text: string) => hub.sendLine(text),
        sendBytes: (bytes: Uint8Array) => hub.sendBytes(bytes),
      }
    },
  }
}

/** Set before the page opens the link: how the pretend hub starts out. */
let hubSetup: Partial<FakeHub>

beforeEach(() => {
  document.body.innerHTML = ''
  globalThis.indexedDB = new IDBFactory()
  localStorage.clear()
  localStorage.setItem(BOARD_STORAGE_KEY, 'devkit-30')
  resetLinked()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  opened = 0
  usbWritten = false
  hubSetup = {}
  setFlashDriver(fakeDriver())
  // The site's firmware is 1.9.0 for both boards.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const board = url.includes('devkit-38') ? 'devkit-38' : 'devkit-30'
      return new Response(
        JSON.stringify({ name: 'ESPER player', version: '1.9.0', board, mediaOffset: 0x1d0000, builds: [{ chipFamily: 'ESP32', parts: [{ path: 'esper_player.bin', offset: 65536, size: 1, sha256: '' }] }] }),
      )
    }),
  )
})

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  window.history.replaceState(null, '', '/pictures')
  setFlashDriver()
  vi.unstubAllGlobals()
})

async function settle(ms = 40) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function mount(path: string) {
  window.history.replaceState(null, '', path)
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root?.render(<App />))
  await settle()
  return container
}

function button(name: string, within: ParentNode = document): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find((item) => item.textContent?.trim() === name)
  if (!found) throw new Error(`no button "${name}"`)
  return found
}

async function click(element: HTMLElement, ms = 60) {
  await act(async () => {
    element.click()
  })
  await settle(ms)
}

function row(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('.boards-child')].find((item) => item.querySelector('h3')?.textContent === name)
  if (!found) throw new Error(`no board "${name}"`)
  return found
}

describe('Boards page', () => {
  it('is in the navbar', async () => {
    await mount('/boards')
    const link = [...document.querySelectorAll<HTMLAnchorElement>('.subtabs a')].find((item) => item.textContent === 'boards')
    expect(document.querySelector('.dock [aria-current="page"]')?.textContent).toBe('link')
    expect(link?.getAttribute('href')).toBe('/boards')
    expect(link?.getAttribute('aria-current')).toBe('page')
  })

  it('connects to the board plugged in and lists the boards it runs', async () => {
    await mount('/boards')
    expect(document.querySelectorAll('.boards-child')).toHaveLength(0)
    await click(button('Connect to it'))
    expect(opened).toBe(1)
    expect(hub.lines.slice(0, 2)).toEqual(['link ?', 'link ping'])
    const bar = row('Bar left')
    expect(bar.textContent).toContain('Strong signal (-41 dBm)')
    expect(bar.textContent).toContain('A picture')
    expect(bar.textContent).toContain('30-pin USB-C ESP32 DevKit')
    const door = row('Door')
    expect(door.textContent).toContain('Not answering')
    expect(document.querySelector('.boards-hub')?.textContent).toContain('Connected over USB')
  })

  it('says when the board plugged in has firmware from before linking', async () => {
    hubSetup = { oldFirmware: true }
    await mount('/boards')
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await act(async () => {
      button('Connect to it').click()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    vi.useRealTimers()
    await settle()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('firmware from before linking')
  })

  it('renames a board and removes one after asking', async () => {
    await mount('/boards')
    await click(button('Connect to it'))
    await click(button('Rename', row('Bar left')))
    const field = document.querySelector<HTMLInputElement>('.boards-child__rename input')!
    expect(field.value).toBe('Bar left')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Bar right')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Save'))
    expect(hub.lines).toContain(`link name ${BAR} Bar right`)
    expect(row('Bar right')).toBeTruthy()

    await click(button('Remove', row('Door')))
    expect(hub.lines.some((line) => line.startsWith('link forget'))).toBe(false)
    await click(button('Remove it', row('Door')))
    expect(hub.lines).toContain(`link forget ${DOOR}`)
    expect(document.querySelectorAll('.boards-child')).toHaveLength(1)
  })

  it('looks for boards and lists each one that joins', async () => {
    await mount('/boards')
    await click(button('Connect to it'))
    await click(button('Look for boards'))
    expect(hub.lines).toContain('link add')
    expect(document.querySelector('.boards-add__looking')?.textContent).toMatch(/Looking for boards… \d+ s left/)
    await act(async () => hub.addBoard('24:6f:28:99:88:77', 'ESPER-8877'))
    await settle(80)
    expect(document.querySelector('.boards-add__looking')?.textContent).toContain('Added: ESPER-8877')
    expect(row('ESPER-8877')).toBeTruthy()
    await click(button('Stop looking'))
    expect(hub.lines).toContain('link add stop')
    expect(document.querySelector('.boards-add__looking')).toBeNull()
  })

  it('updates an older board by radio: the hub copies its own firmware', async () => {
    hubSetup = { children: [{ mac: BAR, name: 'Bar left', board: 'devkit-30', on: true, version: '1.8.1' }] }
    await mount('/boards')
    await click(button('Connect to it'))
    const bar = row('Bar left')
    expect(bar.textContent).toContain('1.8.1 (1.9.0 available)')
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await act(async () => {
      button('Update to 1.9.0', bar).click()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000)
    })
    vi.useRealTimers()
    await settle()
    expect(hub.lines).toContain(`link update ${BAR}`)
    expect(row('Bar left').textContent).not.toContain('available')
  })

  it('makes a board that belongs to another hub leave it', async () => {
    hubSetup = { role: 'child' }
    await mount('/boards')
    await click(button('Connect to it'))
    expect(document.body.textContent).toContain('This board takes what Bar hub sends it')
    await click(button('Leave Bar hub'))
    expect(hub.lines).toContain('link leave')
    expect(document.body.textContent).toContain('Boards it runs')
  })
})

describe('sending to a linked board', () => {
  const linked = {
    me: { mac: HUB, role: 'hub' as const, board: 'devkit-30', version: '1.9.0', hubMac: null, hubName: null },
    children: [
      { mac: BAR, name: 'Bar left', on: true, rssi: -41, board: 'devkit-30', version: '1.9.0', kind: 1, crc32: 1, length: 1 },
      { mac: DOOR, name: 'Door', on: true, rssi: -60, board: 'devkit-38', version: '1.9.0', kind: 1, crc32: 1, length: 1 },
    ],
  }

  it('offers the linked boards, and sends the picture through the board plugged in', async () => {
    setLinked(linked)
    hubSetup = { children: [{ mac: BAR, name: 'Bar left', board: 'devkit-30', on: true, version: '1.9.0' }] }
    await mount('/shots')
    const select = document.querySelector<HTMLSelectElement>('.flash__send-to select')!
    expect([...select.options].map((option) => option.textContent)).toEqual([FLASH_COPY.sendToThis, 'Bar left', 'Door', FLASH_COPY.sendToAll])
    await act(async () => {
      select.value = BAR
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await click(button('Send to Bar left'), 200)
    expect(usbWritten).toBe(false)
    const image = hub.received.get(BAR)!
    expect(readMediaHeader(image)?.length).toBe(image.length - MEDIA_HEADER_BYTES)
    expect(parseShots(image.subarray(MEDIA_HEADER_BYTES))).toBeTruthy()
    expect(document.body.textContent).toContain(FLASH_COPY.doneLinked)
  })

  it('sends this board over USB as before when "This board" is picked', async () => {
    setLinked(linked)
    await mount('/shots')
    expect(button(FLASH_COPY.sendUsb)).toBeTruthy()
    expect(document.body.textContent).not.toContain('Send to Bar left')
  })

  it("forgets a board that's gone from the list as a place to send to", async () => {
    setLinked(linked)
    setSendTarget(DOOR)
    setLinked({ ...linked, children: linked.children.slice(0, 1) })
    await mount('/shots')
    expect(document.querySelector<HTMLSelectElement>('.flash__send-to select')?.value).toBe('self')
  })

  it("on the Shots page, sets a linked board's count by radio and follows its tips", async () => {
    setLinked(linked)
    setSendTarget(BAR)
    hubSetup = { children: [{ mac: BAR, name: 'Bar left', board: 'devkit-30', on: true, version: '1.9.0' }] }
    await mount('/shots')
    // Open the USB link to the hub (as watching its serial output does).
    await click(button(FLASH_COPY.serialWatch))
    await click(button('+1'), 80)
    expect(hub.lines).toContain(`link cmd ${BAR} shots 1`)
    // The board plugged in counts for itself: that isn't this board's count.
    await act(async () => hub.print('I (1) shots: count 9 (tilt)'))
    await settle()
    expect(document.querySelector('.shots-count__number')?.textContent).toBe('1')
    await act(async () => hub.say(`@note ${BAR} shots: count 7 (tilt)`))
    await settle()
    expect(document.querySelector('.shots-count__number')?.textContent).toBe('7')
  })
})
