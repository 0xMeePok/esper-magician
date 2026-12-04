// @vitest-environment node
/**
 * The radio link end to end: the real firmware/main/link.c, built for this computer with stand-ins
 * for the ESP32 (firmware/test/link_sim), runs as a hub and children in separate processes that
 * pass ESP-NOW frames to each other over localhost. The website's own client (hub.ts) drives the
 * hub, as it does over USB. Skipped where there is no C compiler.
 */
import { createSocket } from 'node:dgram'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { crc32, packMediaImage } from '../flash/mediaImage.ts'
import { Hub } from './hub.ts'
import { air, another, buildSim, hasCompiler, stopBoards, work, type Board } from './simBoards.ts'

beforeAll(buildSim)

/** Adds `child` to `hub` the way the Boards page does, and waits until both agree. */
async function link(hub: Hub, child: Board) {
  const joined = child.waitFor(/linked to ESPER-0001/)
  await hub.startAdding()
  await joined
  await hub.stopAdding()
}

afterEach(stopBoards)

function picture(length: number) {
  return packMediaImage('jpeg', Uint8Array.from({ length }, (_, i) => (i * 31 + (i >> 7)) & 0xff), { width: 170, height: 320 })
}

describe.skipIf(!hasCompiler)('the radio link, hub and children together', () => {
  it('adds a board held next to the hub, and both remember it after a restart', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    expect((await hub.list()).me.role).toBe('free')
    await link(hub, child!)
    // The child flashes green when it joins.
    await child!.waitFor(/SIM screen 07e0/, 3000, true)
    const { me, children } = await hub.list(true)
    expect(me.role).toBe('hub')
    expect(children).toEqual([expect.objectContaining({ mac: child!.mac, name: 'ESPER-0002', on: true, board: 'devkit-30', version: expect.any(String) })])

    child!.restart()
    await child!.waitFor(/linked to ESPER-0001/, 5000)
    hubBoard!.restart()
    await hubBoard!.waitFor(/hub for 1 board/, 5000)
    const after = await new Hub(hubBoard!).list(true)
    expect(after.children[0]).toMatchObject({ mac: child!.mac, on: true })
  })

  it("leaves a board that isn't right next to the hub alone", async () => {
    const [hubBoard, far] = await air({}, { rssi: -70 })
    const hub = new Hub(hubBoard!)
    await hub.startAdding()
    await far!.waitFor(/is adding boards \(heard at -70 dBm, needs -45\): hold this board right next to it/)
    await hub.stopAdding()
    expect((await hub.list()).children).toEqual([])
  })

  // Right next to a DevKit, a C3 Super Mini heard it at -60 dBm: too weak for two DevKits.
  it("adds a C3 Super Mini to a DevKit hub, allowing for the C3's weak antenna", { timeout: 15000 }, async () => {
    const [hubBoard, c3] = await air({}, { rssi: -60, c3: true })
    const hub = new Hub(hubBoard!)
    await link(hub, c3!)
    expect((await hub.list(true)).children).toEqual([expect.objectContaining({ mac: c3!.mac, board: 'c3-mini' })])
  })

  it('adds a DevKit to a C3 Super Mini hub the same way', { timeout: 15000 }, async () => {
    const [c3Hub, devkit] = await air({ rssi: -60, c3: true }, {})
    const hub = new Hub(c3Hub!)
    await link(hub, devkit!)
    expect((await hub.list(true)).children).toEqual([expect.objectContaining({ mac: devkit!.mac, board: 'devkit-30' })])
  })

  it('still leaves a C3 Super Mini that is across the room alone', { timeout: 15000 }, async () => {
    const [hubBoard, far] = await air({}, { rssi: -75, c3: true })
    const hub = new Hub(hubBoard!)
    await hub.startAdding()
    await far!.waitFor(/is adding boards \(heard at -75 dBm, needs -65\)/)
    await hub.stopAdding()
    expect((await hub.list()).children).toEqual([])
  })

  it('sends a picture by radio, piece by piece, and the board keeps it', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const image = picture(9000)
    const progress: number[] = []
    const saved = child!.waitFor(/SIM media saved/)
    await hub.sendMedia(child!.mac, image, (fraction) => progress.push(fraction))
    const payloadCrc = new DataView(image.buffer).getUint32(16, true)
    expect(await saved).toContain(`kind 1, 9000 bytes, crc ${payloadCrc.toString(16).padStart(8, '0')}`)
    expect(progress.at(-1)).toBe(1)
    // And says so when asked.
    const { children } = await hub.list(true)
    expect(children[0]).toMatchObject({ kind: 1, crc32: payloadCrc, length: 9000 })
  })

  it("runs a command on the board, once, and refuses the same frame played back", async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    await hub.command(child!.mac, 'shots 3')
    await child!.waitFor(/SIM ran shots 3/, 2000, true)

    // Someone records the command frame and plays it to the board again.
    const frame = hubBoard!
      .sent()
      .map(([, hex]) => Buffer.from(hex, 'hex'))
      .find((bytes) => bytes[3] === 10 /* LINK_CMD */)!
    const socket = createSocket('udp4')
    const packet = Buffer.concat([Buffer.from(hubBoard!.mac.replace(/:/g, ''), 'hex'), Buffer.from([0xe2]), frame])
    await new Promise<void>((resolve) => socket.send(packet, hubBoard!.base + 2, '127.0.0.1', () => resolve()))
    // A frame changed on the way isn't taken either.
    const changed = Buffer.from(packet)
    changed[changed.length - 20]! ^= 0x20
    await new Promise<void>((resolve) => socket.send(changed, hubBoard!.base + 2, '127.0.0.1', () => resolve()))
    socket.close()
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(child!.lines.filter((line) => line.includes('SIM ran')).length).toBe(1)

    // A newer command still goes through.
    await hub.command(child!.mac, 'shots drink 2')
    await child!.waitFor(/SIM ran shots drink 2/, 2000, true)
  })

  it('copies the hub’s own firmware to the board, which restarts on it and is still linked', async () => {
    const app = new Uint8Array(70000).map((_, i) => (i * 13) & 0xff)
    app[0] = 0xe9 // an ESP32 app starts with this
    const image = join(work, 'app.bin')
    writeFileSync(image, app)
    const [hubBoard, child] = await air({ image }, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const progress: number[] = []
    const exited = child!.exited()
    await hub.copyFirmware(child!.mac, (fraction) => progress.push(fraction))
    await child!.waitFor(new RegExp(`SIM ota 70000 bytes crc ${crc32(app).toString(16).padStart(8, '0')}`), 2000, true)
    await child!.waitFor(/SIM boot from ota_1/, 2000, true)
    await exited
    expect(progress.at(-1)).toBe(1)
    expect(progress.length).toBeGreaterThan(2)
    child!.restart()
    await child!.waitFor(/linked to ESPER-0001/)
    expect((await hub.list(true)).children[0]).toMatchObject({ on: true })
  })

  it('keeps what the board had when firmware arrives damaged', async () => {
    const app = new Uint8Array(5000) // doesn't start like an app
    const image = join(work, 'bad.bin')
    writeFileSync(image, app)
    const [hubBoard, child] = await air({ image }, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    await expect(hub.copyFirmware(child!.mac)).rejects.toMatchObject({ problem: 'damaged' })
    expect(child!.lines.some((line) => line.includes('SIM boot from'))).toBe(false)
  })

  it('passes the time to a board whose clock asks, and its notes back to the website', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const asked = hubBoard!.waitFor(/clock: needs the time for ESPER-0002/)
    await child!.sendLine('ask-time')
    await asked
    // The website answers the hub, as it answers the hub's own clock.
    await hubBoard!.sendLine('time 1800000000000 480')
    await child!.waitFor(/SIM clock 18000000\d{5} 480/)

    const notes: string[] = []
    hub.events((event) => {
      if (event.type === 'note') notes.push(`${event.mac} ${event.text}`)
    })
    await child!.sendLine('note shots: count 4 (tilt)')
    await hubBoard!.waitFor(/@note/)
    expect(notes).toEqual([`${child!.mac} shots: count 4 (tilt)`])
  })

  // A board that's off takes a few seconds to give up on, each time it's asked.
  it("says a board is off when it doesn't answer, and forgets it when asked", { timeout: 20000 }, async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    child!.stop()
    await expect(hub.command(child!.mac, 'shots 1')).rejects.toMatchObject({ problem: 'off' })
    expect((await hub.list(true)).children[0]).toMatchObject({ on: false })
    await hub.forget(child!.mac)
    expect((await hub.list()).children).toEqual([])
  })

  it('lets a removed board go, and a board that left can be added to another hub', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const left = child!.waitFor(/not linked to a hub any more/)
    await hub.forget(child!.mac)
    await left
    // Now it can join another hub (switched on only now, so it wasn't added to the first).
    const other = await another(3, hubBoard!)
    const otherHub = new Hub(other)
    const joined = child!.waitFor(/linked to ESPER-0003/)
    await otherHub.startAdding()
    await joined
    // (The first hub, with no boards left, is a plain board again: next to it here, it joins too.)
    expect((await otherHub.list()).children.map((board) => board.mac)).toContain(child!.mac)
  })
})
