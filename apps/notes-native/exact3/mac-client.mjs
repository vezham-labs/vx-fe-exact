import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const notesBinary = app => {
  execFileSync('codesign', ['--verify', '--deep', '--strict', app])
  const property = name =>
    execFileSync(
      'plutil',
      ['-extract', name, 'raw', '-o', '-', join(app, 'Contents/Info.plist')],
      { encoding: 'utf8' }
    ).trim()
  assert.equal(property('CFBundleIdentifier'), 'app.vezham.notes.exact3')
  assert.equal(property('CFBundleExecutable'), 'VezhamNotes')
  return join(app, 'Contents/MacOS', 'VezhamNotes')
}

export const notesClient = (app, release, launches) => {
  const binary = notesBinary(app)
  return (store, label, actions, present, unavailable = false) => {
    const dir = mkdtempSync(join(store.home, label + '-'))
    const path = join(dir, 'probe.json')
    const ready = unavailable ? 'wait-for:count:15000' : 'wait-for:ready:15000'
    const steps = [ready, ...actions, 'wait:300', ready]
    execFileSync(
      binary,
      [
        '--exact-background',
        '--exact-settings-dir',
        join(dir, 'settings'),
        '--exact-probe',
        path,
        '--exact-exit-after-probe',
        '--exact-snapshot-png',
        join(dir, 'view.png'),
        '--exact-script',
        steps.join(';')
      ],
      {
        timeout: 60000,
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          TMPDIR: dir,
          VX_NOTES_DATABASE: store.file,
          EXACT_FEEDBACK: '0'
        }
      }
    )
    const report = JSON.parse(readFileSync(path, 'utf8'))
    assert.deepEqual(report.script.missed, [])
    assert.equal(report.script.steps, steps.length)
    // vx-bot/NOTE: The offline release plan omits the development transport probe.
    if (release) assert(!Object.hasOwn(report, 'transport'))
    else assert.deepEqual(report.transport.violations, [])
    const displayed = new Set(report.texts)
    for (const text of present)
      assert(displayed.has(text), label + ': ' + JSON.stringify(report.texts))
    launches.push({ label, steps: report.script.steps })
    console.log('PASS AppKit', label, steps.length, 'steps')
    return report
  }
}
