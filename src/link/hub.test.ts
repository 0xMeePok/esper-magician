// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { crc32 } from '../flash/mediaImage.ts'
import { BAR, DOOR, FakeHub, HUB } from './fakeHub.ts'
import { Hub, PIECE } from './hub.ts'
import { parseHubLine } from './hubLines.ts'

function picture(length: number) {
  return Uint8Array.from({ length }, (_, i) => (i * 7 + (i >> 8)) & 0xff)
}

describe('reading what the hub says', () => {
  it('reads each kind of answer, names and notes with spaces included', () => {
    expect(parseHubLine(`I (99) link: @me ${DOOR} child devkit-38 1.9.0 ${HUB} Bar hub`)).toEqual({
      type: 'me',
      me: { mac: DOOR, role: 'child', board: 'devkit-38', version: '1.9.0', hubMac: HUB, hubName: 'Bar hub' },
    })
    expect(parseHubLine(`I (99) link: @me ${HUB} free devkit-30 1.9.0 - -`)).toMatchObject({ me: { role: 'free', hubMac: null, hubName: null } })
    expect(parseHubLine(`I (99) link: @child ${BAR} on -41 devkit-30 1.9.0 2 0a0b0c0d 5420 Bar left`)).toEqual({
      type: 'child',
      child: { mac: BAR, name: 'Bar left', on: true, rssi: -41, board: 'devkit-30', version: '1.9.0', kind: 2, crc32: 0x0a0b0c0d, length: 5420 },
    })
    expect(parseHubLine(`I (99) link: @child ${DOOR} off - - - - - - ESPER-2233`)).toEqual({
      type: 'child',
      child: { mac: DOOR, name: 'ESPER-2233', on: false, rssi: null, board: null, version: null, kind: null, crc32: null, length: null },
    })
    expect(parseHubLine(`I (99) link: @added ${BAR} devkit-30 1.9.0 ESPER-BBCC`)).toEqual({
      type: 'added',
      mac: BAR,
      board: 'devkit-30',
      version: '1.9.0',
      name: 'ESPER-BBCC',
    })
    expect(parseHubLine(`I (99) link: @note ${BAR} shots: count 4 (tilt)`)).toEqual({ type: 'note', mac: BAR, text: 'shots: count 4 (tilt)' })
    expect(parseHubLine(`I (99) link: @fail ${BAR} other-board`)).toEqual({ type: 'fail', mac: BAR, why: 'other-board' })
    expect(parseHubLine('I (99) link: @fail - child')).toEqual({ type: 'fail', mac: null, why: 'child' })
    expect(parseHubLine(`I (99) link: @fail ${BAR} something-new`)).toEqual({ type: 'fail', mac: BAR, why: 'failed' })
    expect(parseHubLine(`I (99) link: @again ${BAR} 2048`)).toEqual({ type: 'again', mac: BAR, sent: 2048 })
    expect(parseHubLine('I (99) link: @adding 60')).toEqual({ type: 'adding', seconds: 60 })
    expect(parseHubLine('I (99) link: @list')).toEqual({ type: 'list' })
  })

  it("ignores the board's other lines, and damaged ones", () => {
    expect(parseHubLine('I (99) shots: count 4')).toBeNull()
    expect(parseHubLine('I (99) link: answering ESPER-0001, which is adding boards (-38 dBm)')).toBeNull()
    expect(parseHubLine('I (99) link: @child not-a-mac on')).toBeNull()
    expect(parseHubLine('I (99) link: @ack 24:6f:28:aa:bb:cc')).toBeNull()
    expect(parseHubLine('I (99) link: @mystery')).toBeNull()
  })
})

describe('the hub', () => {
  it('lists itself and the boards it added', async () => {
    const hub = new Hub(new FakeHub())
    const { me, children } = await hub.list()
    expect(me).toMatchObject({ mac: HUB, role: 'hub' })
    expect(children.map((child) => [child.name, child.on])).toEqual([
      ['Bar left', true],
      ['Door', false],
    ])
  })

  it('says when the board has firmware from before linking, or its radio is off', async () => {
    const old = new FakeHub()
    old.oldFirmware = true
    await expect(new Hub(old, 0.001).list()).rejects.toMatchObject({ problem: 'old-firmware' })
    const off = new FakeHub()
    off.radioOff = true
    await expect(new Hub(off, 0.001).list()).rejects.toMatchObject({ problem: 'radio-off' })
  })

  it('sends a picture in pieces, each with its CRC, and finishes it', async () => {
    const fake = new FakeHub()
    const image = picture(PIECE * 3 + 100)
    const progress: number[] = []
    await new Hub(fake).sendMedia(BAR, image, (fraction) => progress.push(fraction))
    expect(fake.received.get(BAR)).toEqual(image)
    expect(fake.lines[0]).toBe(`link send ${BAR} media ${image.length} ${crc32(image).toString(16).padStart(8, '0')}`)
    expect(fake.lines.filter((line) => line.startsWith('link data'))).toHaveLength(4)
    expect(fake.lines.at(-1)).toBe('link end')
    expect(progress.at(-1)).toBe(1)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
  })

  it('sends a piece again when the hub asks', async () => {
    const fake = new FakeHub()
    fake.garble.add(PIECE)
    const image = picture(PIECE * 2 + 1)
    await new Hub(fake).sendMedia(BAR, image)
    expect(fake.received.get(BAR)).toEqual(image)
    expect(fake.lines.filter((line) => line.startsWith(`link data ${PIECE} `))).toHaveLength(2)
  })

  it("stops when the board doesn't answer, and says so", async () => {
    const off = new FakeHub()
    await expect(new Hub(off).sendMedia(DOOR, picture(10))).rejects.toMatchObject({ problem: 'off' })
    const drops = new FakeHub()
    drops.dropAfter = PIECE
    await expect(new Hub(drops).sendMedia(BAR, picture(PIECE * 3))).rejects.toMatchObject({ problem: 'off' })
    expect(drops.lines.at(-1)).toMatch(/^link data /)
  })

  it('gives up on a silent hub and lets the board go back to what it showed', async () => {
    const fake = new FakeHub()
    fake.quietAfterReady = true
    await expect(new Hub(fake, 0.001).sendMedia(BAR, picture(PIECE * 2))).rejects.toMatchObject({ problem: 'no-answer' })
    expect(fake.lines.at(-1)).toBe('link cancel')
  })

  it('has the hub copy its own firmware to a board like it, and refuses another kind', async () => {
    const fake = new FakeHub()
    const progress: number[] = []
    await new Hub(fake).copyFirmware(BAR, (fraction) => progress.push(fraction))
    expect(progress).toEqual([0.5, 1, 1])
    fake.children[1]!.on = true
    await expect(new Hub(fake).copyFirmware(DOOR)).rejects.toMatchObject({ problem: 'other-board' })
  })

  it('renames, forgets and runs commands on a board', async () => {
    const fake = new FakeHub()
    const hub = new Hub(fake)
    await hub.rename(BAR, 'Bar\nright ')
    await hub.command(BAR, 'shots 3')
    await hub.forget(DOOR)
    expect(fake.lines).toEqual([`link name ${BAR} Bar right`, `link cmd ${BAR} shots 3`, `link forget ${DOOR}`])
    await expect(hub.command(DOOR, 'shots 0')).rejects.toMatchObject({ problem: 'off' })
  })

  it('starts and stops adding boards', async () => {
    const fake = new FakeHub()
    const hub = new Hub(fake)
    expect(await hub.startAdding()).toBe(60)
    await hub.stopAdding()
    expect(fake.lines).toEqual(['link add', 'link add stop'])
  })
})
