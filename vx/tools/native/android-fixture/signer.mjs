import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// vx-bot/NOTE: SDK 37 reports the signature scheme in place of the old ordinal.
// Only the leaf certificate identifies the signer. The public key has a separate digest.
export const certificateDigest = report => {
  const lines = report.split(/\r?\n/)
  const counts = lines.filter(line => line.startsWith('Number of signers:'))
  assert.deepEqual(counts, ['Number of signers: 1'], 'Expected one APK signer')
  const rows = lines.filter(
    line =>
      / certificate SHA-256 digest:/.test(line) && !line.includes('public key')
  )
  assert.equal(rows.length, 1, 'Expected one APK signing certificate')
  const match =
    /^(?:V3\.0 Signer:|Signer #1) certificate SHA-256 digest: ([a-f0-9]{64})$/.exec(
      rows[0]
    )
  assert(match, 'Unrecognized APK signing certificate')
  return match[1]
}

if (import.meta.main) console.log(certificateDigest(readFileSync(0, 'utf8')))
