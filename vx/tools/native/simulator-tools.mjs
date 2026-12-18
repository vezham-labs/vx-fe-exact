import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

export const head = cwd => {
  const sha = execFileSync('git', ['rev-parse', '--verify', 'HEAD^{commit}'], {
    cwd,
    encoding: 'utf8'
  }).trim()
  assert.match(sha, /^[a-f0-9]{40}$/)
  return sha
}
export const verifyBundle = app =>
  execFileSync('/usr/bin/codesign', [
    '--verify',
    '--deep',
    '--strict',
    resolve(app)
  ])
export const copyBundle = (app, target) =>
  execFileSync('/usr/bin/ditto', ['--norsrc', resolve(app), resolve(target)])
export const packageBundle = (kit, target) =>
  execFileSync('/usr/bin/ditto', [
    '-c',
    '-k',
    '--norsrc',
    '--keepParent',
    resolve(kit),
    resolve(target)
  ])
