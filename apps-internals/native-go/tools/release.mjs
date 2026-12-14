import assert from 'node:assert/strict'

import { archive, checkRepo, retrieve } from './private-release.mjs'

const {
  VX_SIGNED_OUTPUT: output,
  VX_INSTALL_PIN: pin,
  CI,
  GITHUB_ACTIONS
} = process.env
assert(!CI && !GITHUB_ACTIONS, 'Use a private Mac or installation host')
process.umask(0o077)
switch (process.argv[2]) {
  case 'check':
    checkRepo()
    console.log('Verified the private Native Go release destination.')
    break
  case 'archive':
    assert(
      process.env.VX_ARCHIVE_ADHOC === '1',
      'Set VX_ARCHIVE_ADHOC=1 on the private signer to upload this kit'
    )
    console.log('Verified private release. VX_INSTALL_PIN=' + archive(output))
    break
  case 'fetch': {
    const record = retrieve(output, pin)
    console.log('Verified Native Go IPA for revision', record.commit)
    break
  }
  default:
    throw new Error('Choose check, archive or fetch')
}
