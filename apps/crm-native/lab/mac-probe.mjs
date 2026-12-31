import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const binary = join(resolve(process.argv[2]), 'Contents/MacOS/CRMNotesLab')
export const visitApp = async (
  base,
  label,
  steps,
  visible,
  hidden = [],
  checkPublic
) => {
  const profile = join(base, 'app')
  const path = join(base, label + '.json')
  await run(
    binary,
    [
      '--exact-background',
      '--exact-settings-dir',
      join(base, 'settings'),
      '--exact-probe',
      path,
      '--exact-exit-after-probe',
      '--exact-script',
      steps.join(';')
    ],
    {
      env: {
        PATH: process.env.PATH,
        HOME: base,
        TMPDIR: base,
        VX_CRM_LAB: profile,
        EXACT_FEEDBACK: '0'
      },
      timeout: 60000
    }
  )
  const raw = readFileSync(path, 'utf8')
  checkPublic?.(raw)
  const report = JSON.parse(raw)
  assert.deepEqual(
    report.script.missed,
    [],
    label + ' ' + JSON.stringify(report.texts)
  )
  assert.equal(report.script.steps, steps.length)
  if (report.transport) assert.deepEqual(report.transport.violations, [])
  assert(Array.isArray(report.texts), label + ' missing AppKit text list')
  const texts = new Set(report.texts)
  for (const text of visible)
    assert(texts.has(text), label + ' ' + JSON.stringify(report.texts))
  for (const text of hidden)
    assert(!texts.has(text), label + ' unexpected visible text')
  assert.doesNotMatch(JSON.stringify(report.texts), /Bearer |[a-f0-9]{64}/i)
  console.log('PASS', label, steps.length)
}
export const wait = key => 'wait-for:' + key + ':12000'
export const save = value => [
  wait('draft'),
  'type:draft:' + value,
  'press:save',
  wait('sync')
]
export const sync = [wait('sync'), 'press:sync']
