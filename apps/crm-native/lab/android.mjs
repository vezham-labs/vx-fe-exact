import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

import { sha } from '../../../apps-internals/native-go/tools/exact3/android-probe.mjs'

// vx-bot/NOTE: Work only in the owned activity. Read after every input and
// never retry a tap or edit on timeout.
export const exercise = async ({
  active,
  read,
  tap,
  sh,
  nodeFor,
  see,
  root,
  status
}) => {
  assert.equal(status.project, 'crm')
  assert.equal(status.generation, 1)
  let screen
  const checks = []
  const load = async () => {
    screen = await read()
    writeFileSync(join(root, 'rows.json'), JSON.stringify(screen))
  }
  const has = (...ids) => nodeFor(screen.nodes, ...ids)
  const untilVisible = async (...ids) => {
    for (let i = 0; i < 4 && !has(...ids); i++) {
      console.log('Waiting for CRM', ids[0], i + 1)
      await pause(350)
      await load()
    }
    assert(has(...ids), 'Timed out waiting for ' + ids[0])
  }
  const press = async (key, label, next) => {
    console.log('CRM tap', key)
    await tap(screen, key, label)
    await load()
    if (next) await untilVisible(next)
  }
  const expect = (...labels) => see(screen, ...labels)
  const capture = phase => {
    active()
    const image = execFileSync(
      'adb',
      ['-s', 'emulator-5584', 'exec-out', 'screencap', '-p'],
      { timeout: 15000, maxBuffer: 8 * 1024 * 1024 }
    )
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    writeFileSync(join(root, phase + '.png'), image)
    checks.push({
      phase,
      tree: screen.hash,
      capture: sha(image),
      width: image.readUInt32BE(16),
      height: image.readUInt32BE(20)
    })
    console.log('PASS CRM', phase)
  }
  const type = async (key, label, value) => {
    await press(key, label)
    assert(
      screen.nodes.some(
        n => n.class === 'android.widget.EditText' && n.focused === 'true'
      )
    )
    active()
    sh('input', 'text', value.replaceAll(' ', '%s'))
    await pause(380)
    await load()
    expect(value)
    active()
    if (
      /mInputShown=true|isInputViewShown=true/.test(
        sh('dumpsys', 'input_method')
      )
    ) {
      sh('input', 'keyevent', 'KEYCODE_BACK')
      await pause(440)
      await load()
    }
  }
  await load()
  expect('Vezham CRM', '10000 contacts')
  expect('open-1', 'open-8')
  assert.equal(has('previous').enabled, 'false')
  // vx-bot/NOTE: Check the first page and button position before the first tap.
  const first = has('next').bounds
  await load()
  assert.equal(has('next').bounds, first)
  await press('next', 'Next', 'open-9')
  assert.equal(has('previous').enabled, 'true')
  await press('open-9', 'Mira Rao 9')
  expect('#/north/9')
  await press('back', 'Back')
  await press('previous', 'Previous', 'open-1')
  await press('sort', 'ID ↑', 'open-10000')
  await press('open-10000', 'Lina Roy 10000')
  expect('#/north/10000')
  await press('back', 'Back')
  await press('filter', 'Leads', '3334 contacts')
  expect('3334 contacts')
  await type('search', 'Name or company', 'Canopy')
  await untilVisible('667 contacts')
  expect('667 contacts')
  await press('workspace', 'North')
  expect('Viewer')
  await press('workspace', 'South')
  expect('Editor')
  await press('open-1', 'Mira Rao')
  expect('#/north/1')
  await type('draft', 'New note', 'Send quote')
  capture('directory')
  await press('save', 'Save offline', 'Test conflict')
  expect('Send quote', 'Test conflict')
  await press('attach', 'Attach .txt', 'brief.txt')
  expect('brief.txt')
  await press('conflict', 'Test conflict', 'Keep mine')
  expect('Send quote', 'Follow up on Friday', 'Keep mine', 'Use remote')
  capture('conflict')
  await press('theirs', 'Use remote', 'Save offline')
  expect('Save offline', 'Follow up on Friday', 'brief.txt', 'Send quote')
  assert(!has('sync', 'Sync'))
  capture('resolved')
  await press('workspace', 'North')
  expect('Viewer')
  await press('open-1', 'Sam Lee')
  expect('#/south/1')
  assert(
    !has(
      'Save offline',
      'New note',
      'Send quote',
      'brief.txt',
      'Follow up on Friday'
    )
  )
  await press('workspace', 'South')
  await press('locale', 'ES')
  expect('10000 contactos')
  await press('open-1', 'Mira Rao')
  expect('Guardar', 'Send quote', 'Follow up on Friday')
  await press('locale', 'EN')
  await type('draft', 'New note', 'Keep this')
  await press('save', 'Save offline', 'Test conflict')
  await press('conflict', 'Test conflict', 'Keep mine')
  await press('mine', 'Keep mine', 'Save offline')
  expect('Save offline', 'Keep this', 'Send quote')
  assert(!has('sync', 'Sync'))
  capture('returned')
  return checks
}
