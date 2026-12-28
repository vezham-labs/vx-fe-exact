import assert from 'node:assert/strict'

import {
  digest,
  hash,
  manifest
} from '../../../../vx/tools/release/exact3-payload.mjs'

// vx-bot/NOTE: Simulator installation can normalize file modes. Compare paths and contents
// across machines, and check both paths and modes while copying on the builder.
export { digest }
export const artifactTree = folder => {
  const tree = manifest(folder)
  assert(tree.length > 0)
  assert(!tree.some(row => row.file.endsWith('.mobileprovision')))
  return tree
}
export const artifactDigest = folder =>
  hash(
    JSON.stringify(
      artifactTree(folder).map(({ file, size, sha256 }) => ({
        file,
        size,
        sha256
      }))
    )
  )
