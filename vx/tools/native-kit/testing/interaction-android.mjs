import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

import { sha } from './android-probe.mjs'

// vx-bot/NOTE: Work only in the owned activity. Read after every input and
// never retry a tap or edit on timeout.
export const androidInteraction =
  (project, run) =>
  async ({ active, read, tap, sh, nodeFor, see, root, status }) => {
    assert.equal(status.project, project)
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
        console.log('Waiting for ' + project, ids[0], i + 1)
        await pause(350)
        await load()
      }
      assert(has(...ids), 'Timed out waiting for ' + ids[0])
    }
    const press = async (key, label, next) => {
      console.log(project + ' tap', key)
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
      console.log('PASS ' + project, phase)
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
    await run({ has, untilVisible, press, expect, capture, type, load })
    return checks
  }
