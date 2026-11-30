// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { problemMessage } from './copy.ts'
import { UsbError, writeOverUsb } from './usb.ts'

// A flasher that connects, then never answers again: what "stuck at 0%" was.
vi.mock('esptool-js', () => ({
  Transport: class {
    disconnect = vi.fn(() => new Promise(() => {})) // stuck too
  },
  ESPLoader: class {
    main() {
      return new Promise(() => {})
    }
  },
}))

describe('sending over USB', () => {
  it("gives up on a screen that stops answering, lets go of the port, and says what to do", async () => {
    const close = vi.fn(async () => {})
    const port = { close } as unknown as SerialPort
    const progress = vi.fn()
    const error = await writeOverUsb(port, { chipFamily: 'ESP32', parts: [] }, progress, () => {}, 50).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(UsbError)
    expect((error as UsbError).problem).toBe('stalled')
    expect(close).toHaveBeenCalled()
    expect(progress).not.toHaveBeenCalled()
    expect(problemMessage('stalled')).toContain('unplug it, plug it back in')
  }, 10000)
})
