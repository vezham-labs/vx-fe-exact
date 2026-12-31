import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { webPayload } from '../vx/tools/native-kit/web-payload.mjs'

let root
const write = (file, value) => writeFileSync(join(root, file), value)
const shell = stamp =>
  '<script>$R[10]={i:"__root__\0",u:' + stamp + ',s:"success",ssr:!0}</script>'
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vx-public-'))
  mkdirSync(join(root, 'routes'))
  write('_shell.html', shell(1797636826351))
  write('routes/client.js', 'const build = 1797636826351')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('retains raw hashes and ignores only the prerendered route time during comparison', () => {
  const first = webPayload(root)
  const updated = shell(1797636826352)
  write('_shell.html', updated)
  const next = webPayload(root)
  expect(next.raw).not.toBe(first.raw)
  expect(next.normalized).toBe(first.normalized)
  expect(readFileSync(join(root, '_shell.html'), 'utf8')).toBe(updated)
  write('routes/client.js', 'const build = 1797636826352')
  expect(webPayload(root).normalized).not.toBe(first.normalized)
  write('routes/client.js', 'const build = 1797636826351')
  write('_shell.html', updated + '<footer>1797636826352</footer>')
  expect(webPayload(root).normalized).not.toBe(first.normalized)
})

it.each([
  'routes/page.d.ts',
  'routes/page.d.ts.map',
  'tsconfig.app.tsbuildinfo'
])('refuses %s in a web build', file => {
  write(file, 'compiler metadata')
  expect(() => webPayload(root)).toThrow(/Compiler output/)
})

it('rejects a missing build or empty shell', () => {
  rmSync(join(root, '_shell.html'))
  expect(() => webPayload(root)).toThrow(/Missing prerendered/)
  write('_shell.html', '')
  expect(() => webPayload(root)).toThrow(/Empty prerendered/)
})
