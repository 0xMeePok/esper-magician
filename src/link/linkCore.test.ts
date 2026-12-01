// @vitest-environment node
/**
 * The boards sign every radio frame with their own SHA-256 and HMAC (firmware/main/link_core.c).
 * These tests compile it and check it against Node's, and that a frame changed on the way, or
 * signed with another key or for other boards, is refused. Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const host = join(mkdtempSync(join(tmpdir(), 'esper-link-')), 'link_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-I', join(firmware, 'main'), join(firmware, 'test/link_host.c'), join(firmware, 'main/link_core.c'), '-o', host])
})

function run(...args: string[]): string {
  return execFileSync(host, args, { encoding: 'utf8' }).trim()
}

const hex = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString('hex')
const macBytes = (mac: string) => Buffer.from(mac.replace(/:/g, ''), 'hex')

const HUB = '24:6f:28:aa:bb:cc'
const CHILD = '24:6f:28:11:22:33'

/** A frame as link_core.c lays it out, signed with Node's HMAC. */
function frame(key: Buffer, from: string, to: string, type: number, seq: number, nonce: number, payload: Buffer): Buffer {
  const head = Buffer.alloc(12)
  head.write('EL', 0, 'latin1')
  head[2] = 1
  head[3] = type
  head.writeUInt32LE(seq, 4)
  head.writeUInt32LE(nonce, 8)
  const body = Buffer.concat([head, payload])
  const tag = createHmac('sha256', key).update(macBytes(from)).update(macBytes(to)).update(body).digest().subarray(0, 16)
  return Buffer.concat([body, tag])
}

describe.skipIf(!hasCompiler)('the boards sign their radio frames', () => {
  it('hashes as SHA-256 does, across block edges', () => {
    for (const length of [0, 3, 55, 56, 63, 64, 65, 119, 128, 1000]) {
      const data = randomBytes(length)
      expect(run('sha256', hex(data))).toBe(createHash('sha256').update(data).digest('hex'))
    }
  })

  it('signs as HMAC-SHA256 does, with short and long keys', () => {
    for (const keyLength of [1, 32, 64, 65, 100]) {
      const key = randomBytes(keyLength)
      const message = randomBytes(77)
      expect(run('hmac', hex(key), hex(message))).toBe(createHmac('sha256', key).update(message).digest('hex'))
    }
  })

  it('works out the shared key from the secret, both addresses and both public keys', () => {
    const [secret, hubPub, childPub] = [randomBytes(32), randomBytes(32), randomBytes(32)]
    const expected = createHash('sha256')
      .update('esper-link 1')
      .update(secret)
      .update(macBytes(HUB))
      .update(macBytes(CHILD))
      .update(hubPub)
      .update(childPub)
      .digest('hex')
    expect(run('derive', hex(secret), HUB, CHILD, hex(hubPub), hex(childPub))).toBe(expected)
  })

  it('lays out and signs a frame, and reads it back', () => {
    const key = randomBytes(32)
    const payload = randomBytes(40)
    const signed = run('sign', hex(key), HUB, CHILD, '7', '4000000000', '305419896', hex(payload))
    expect(signed).toBe(hex(frame(key, HUB, CHILD, 7, 4000000000, 305419896, payload)))
    expect(run('verify', hex(key), HUB, CHILD, signed)).toBe(`ok 7 4000000000 305419896 ${hex(payload)}`)
  })

  it('refuses a frame that was changed, signed with another key, or meant for another board', () => {
    const key = randomBytes(32)
    const signed = Buffer.from(run('sign', hex(key), HUB, CHILD, '10', '5', '9', hex(Buffer.from('shots 3'))), 'hex')
    const changed = Buffer.from(signed)
    changed[changed.length - 20]! ^= 1
    expect(run('verify', hex(key), HUB, CHILD, hex(changed))).toBe('bad tag')
    expect(run('verify', hex(randomBytes(32)), HUB, CHILD, hex(signed))).toBe('bad tag')
    expect(run('verify', hex(key), HUB, '24:6f:28:11:22:34', hex(signed))).toBe('bad tag')
    // Sent back the other way (a child's frame played to the hub as its own).
    expect(run('verify', hex(key), CHILD, HUB, hex(signed))).toBe('bad tag')
    // Cut short: too short to hold a tag at all, or with the tag cut off.
    expect(run('verify', hex(key), HUB, CHILD, hex(signed.subarray(0, 20)))).toBe('not a frame')
    expect(run('verify', hex(key), HUB, CHILD, hex(signed.subarray(0, signed.length - 1)))).toBe('bad tag')
    expect(run('verify', hex(key), HUB, CHILD, '454c0201')).toBe('not a frame')
    // Another version, and an unknown type.
    const other = Buffer.from(signed)
    other[2] = 2
    expect(run('verify', hex(key), HUB, CHILD, hex(other))).toBe('not a frame')
    other[2] = 1
    other[3] = 99
    expect(run('verify', hex(key), HUB, CHILD, hex(other))).toBe('not a frame')
  })

  it('takes the adding offer unsigned, and nothing longer than a frame', () => {
    const offer = Buffer.concat([Buffer.from('454c0101', 'hex'), Buffer.alloc(8), randomBytes(56)])
    expect(run('verify', hex(randomBytes(32)), HUB, CHILD, hex(offer))).toMatch(/^ok 1 0 0 /)
    expect(run('sign', hex(randomBytes(32)), HUB, CHILD, '7', '1', '1', hex(randomBytes(1443)))).toBe('too long')
    expect(run('sign', hex(randomBytes(32)), HUB, CHILD, '7', '1', '1', hex(randomBytes(1442)))).toHaveLength(1470 * 2)
  })

  it('runs each command once, answers a resend again, and drops older ones', () => {
    expect(run('seq', '5', '6')).toBe('new')
    expect(run('seq', '5', '5')).toBe('again')
    expect(run('seq', '5', '4')).toBe('old')
  })

  it('keeps names in their fields without cutting a character in half', () => {
    expect(run('text', '24', 'Bar left')).toBe('Bar left')
    expect(run('text', '8', 'abcdefghij')).toBe('abcdefg')
    // "é" is two bytes: after five letters it just fits in 7 bytes; after six, only half of it would.
    expect(run('text', '8', 'abcdeé')).toBe('abcdeé')
    expect(run('text', '8', 'abcdefé')).toBe('abcdef')
  })

  it('reads and writes MAC addresses, and names a board from the end of its own', () => {
    expect(run('mac', '24:6F:28:AA:BB:CC')).toBe('24:6f:28:aa:bb:cc ESPER-BBCC')
    expect(run('mac', '24:6f:28:aa:bb')).toBe('bad')
    expect(run('mac', '24-6f-28-aa-bb-cc')).toBe('bad')
  })
})
