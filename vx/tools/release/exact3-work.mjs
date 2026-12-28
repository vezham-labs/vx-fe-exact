import assert from 'node:assert/strict'
import { chmodSync, cpSync, mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apps, manifest } from './exact3-payload.mjs'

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
