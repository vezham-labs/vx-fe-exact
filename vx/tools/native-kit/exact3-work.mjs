import assert from 'node:assert/strict'
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  statSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { releaseApps as apps, hash, manifest } from './exact3-payload.mjs'

// vx-bot/NOTE: The Apple linker can change the final UUID when the paths of identical objects differ in length. Use private, unique roots of equal byte length.
export const createBuildRoot = (product, parent = tmpdir()) => {
  assert(Object.hasOwn(apps, product))
  const prefix = join(realpathSync(parent), 'vx-mac-' + product + '-')
  const padding = 96 - Buffer.byteLength(prefix) - 6
  assert(padding >= 0, 'Use a shorter TMPDIR for the Exact 3 Mac release')
  const root = mkdtempSync(prefix + '_'.repeat(padding))
  chmodSync(root, 0o700)
  return root
}

// vx-bot/NOTE: Apple provisions one private .pilot folder per action. Use the same source path in each VM, and never reuse a previous run or a linked folder.
export const cloudDeviceRoot = (base, product) => {
  assert(Object.hasOwn(apps, product))
  assert.equal(realpathSync(base), base)
  const info = statSync(base)
  assert(
    info.isDirectory() &&
      info.uid === process.getuid() &&
      (info.mode & 0o077) === 0,
    'Private worker directory required'
  )
  const root = join(base, 'ios-' + product)
  mkdirSync(root, { mode: 0o700 })
  return root
}

export const deviceEnvironment = (env, root, epoch, product) => {
  assert.match(epoch, /^[1-9][0-9]*$/)
  assert.equal(env.ZERO_AR_DATE, '1')
  const tmp = join(root, 'tmp')
  mkdirSync(tmp, { mode: 0o700 })
  return {
    ...env,
    TMPDIR: tmp,
    TMP: tmp,
    TEMP: tmp,
    SOURCE_DATE_EPOCH: epoch,
    SWIFT_DETERMINISTIC_HASHING: '1',
    // vx-bot/NOTE: Apply only to the child building the unsigned device host. Keep the linker's content-based UUID and dSYM.
    ADDITIONAL_SWIFT_DRIVER_FLAGS:
      '-num-threads 1 -Xlinker -reproducible' +
      (product === 'notes' ? ' -Xlinker -objc_stubs_small' : ''),
    CLANG_MODULE_CACHE_PATH: join(root, 'clang-cache'),
    SWIFT_MODULECACHE_PATH: join(root, 'swift-cache')
  }
}

// vx-bot/NOTE: copyFile preserves checkout permissions. Normalize only these private source copies before the compiler reads them.
export const stageInputs = source => {
  for (const { file } of manifest(source)) chmodSync(join(source, file), 0o644)
  return manifest(source)
}

// vx-bot/NOTE: Only synchronous compiler and app copy operations use this mask. Keep the surrounding CLI and local test stores under the caller's mask.
export const withBuildMask = compile => {
  const original = process.umask(0o022)
  try {
    return compile()
  } finally {
    process.umask(original)
  }
}

// vx-bot/NOTE: Recursive copies on macOS can apply a restrictive caller mask to every item. Verify the exact resource and executable modes before signing.
export const copyForRecovery = (source, copy, expected) => {
  assert.deepEqual(manifest(source), expected)
  withBuildMask(() =>
    cpSync(source, copy, { recursive: true, errorOnExist: true, force: false })
  )
  assert.deepEqual(manifest(copy), expected)
}

// vx-bot/NOTE: Report the location of drift without exporting the program or symbols. The verifier still compares the complete file.
export const deviceSections = (contents, layout) => {
  const sections = []
  const header =
    /^Section\s+sectname (\S+)\s+segname (\S+)\s+addr 0x[\da-f]+\s+size (0x[\da-f]+)\s+offset (\d+)/gim
  for (const [, name, segment, hex, position] of layout.matchAll(header)) {
    const offset = Number(position)
    const size = Number(hex)
    if (!offset || !size) continue
    assert(
      Number.isSafeInteger(offset + size) && offset + size <= contents.length
    )
    sections.push({
      segment,
      name,
      offset,
      size,
      digest: hash(contents.subarray(offset, offset + size))
    })
  }
  assert(
    sections.some(
      section => section.name === '__text' && section.segment === '__TEXT'
    )
  )
  return sections
}

// vx-bot/NOTE: Each compact arm64 selector stub ends in a direct B instruction.
// Check the branch as well as the stride, since some padded tables also divide by 12.
export const verifyCompactStubs = (binary, sections) => {
  const stub = sections.find(
    s => s.segment === '__TEXT' && s.name === '__objc_stubs'
  )
  assert(
    stub && stub.size > 0 && stub.size % 12 === 0,
    'Expected compact arm64 selector stubs for Notes'
  )
  for (let pos = stub.offset; pos < stub.offset + stub.size; pos += 12)
    assert.equal(
      binary.readUInt32LE(pos + 8) >>> 26,
      5,
      'Missing selector branch'
    )
}
