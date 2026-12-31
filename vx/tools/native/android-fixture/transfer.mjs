import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'

import { readClosedNotebook } from '../../../../apps/notes-native/exact3/mobile-session.mjs'
import { verifyKit } from '../../native-kit/exact3-kit.mjs'

const fingerprint = bytes =>
  createHash('sha256').update(bytes).digest('base64url')
const limit = 256 * 1024
const valid = bytes => {
  assert(bytes.length >= 512 && bytes.length <= limit)
  assert.equal(bytes.subarray(0, 16).toString(), 'SQLite format 3\0')
  return bytes
}

const device = (...args) => {
  const res = spawnSync('adb', args, {
    encoding: 'utf8',
    timeout: 45000,
    maxBuffer: 1024 * 1024
  })
  assert.equal(res.status, 0, 'Android lab command failed')
  return res.stdout.replaceAll('\r', '').trim()
}

// vx-bot/NOTE: The Android shell can start instrumentation. Check the exact emulator, installed bytes and closed app before each operation.
export const fixtureTransfer = (env, command = device) => {
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_ANDROID_SERIAL: serial,
    VX_FIXTURE_RUN: run
  } = env
  assert.match(serial ?? '', /^emulator-\d{4,5}$/)
  assert.match(run ?? '', /^[a-f0-9]{32}$/)
  const kit = verifyKit(dir, name, receipt)
  assert.equal(kit.target, 'android')
  const { bundle } = kit
  const companion = bundle + '.fixture'
  const adb = (...args) => command('-s', serial, ...args)
  const sh = (...args) => adb('shell', ...args)
  const installed = (id, sha) => {
    const match =
      /^package:(\/data\/app\/[a-zA-Z0-9~_./+=-]+\/base\.apk)$/.exec(
        sh('pm', 'path', id)
      )
    assert(match && !match[1].includes('..'), 'Expected one installed APK')
    assert.equal(
      sh('sha256sum', match[1]).split(/\s/)[0],
      sha,
      'Installed APK changed'
    )
  }
  const invoke = (...extras) => {
    assert.equal(
      adb('emu', 'avd', 'name').split('\n')[0],
      'Medium_Phone_API_36.1'
    )
    assert.equal(
      sh('getprop', 'ro.boot.qemu') === '1' ||
        sh('getprop', 'ro.kernel.qemu') === '1',
      true
    )
    assert.equal(sh('getprop', 'sys.boot_completed'), '1')
    assert(Number(sh('getprop', 'ro.build.version.sdk')) >= 31)
    assert(
      sh('getprop', 'ro.product.cpu.abilist').split(',').includes('arm64-v8a')
    )
    installed(bundle, kit.sha256)
    installed(companion, kit.fixtureSHA256)
    const processes = sh('ps', '-A', '-o', 'NAME').split(/\s+/)
    assert(
      !processes.some(p => p === bundle || p.startsWith(bundle + ':')),
      'Close the lab app first'
    )
    const result = sh(
      'am',
      'instrument',
      '-w',
      '-r',
      '-e',
      'run',
      run,
      ...extras,
      companion + '/app.vezham.lab.PilotTest'
    )
    const fields = Array.from(
      result.matchAll(/^INSTRUMENTATION_RESULT: fixture=([a-zA-Z0-9_-]+)$/gm)
    )
    assert(
      fields.length === 1 &&
        result.endsWith('INSTRUMENTATION_CODE: -1') &&
        !result.includes('INSTRUMENTATION_FAILED'),
      'Fixture session refused'
    )
    assert(fields[0][1].length <= 24576)
    return fields[0][1]
  }
  return {
    seed(source, previous) {
      const bytes = valid(readClosedNotebook(source))
      const data = gzipSync(bytes).toString('base64url')
      assert(data.length <= 24576)
      const args = ['-e', 'seed', data]
      if (previous)
        args.push(
          '-e',
          'previous',
          fingerprint(valid(readClosedNotebook(previous)))
        )
      assert.equal(invoke(...args), fingerprint(bytes), 'Seed digest mismatch')
    },
    capture(file) {
      const bytes = valid(
        gunzipSync(Buffer.from(invoke(), 'base64url'), {
          maxOutputLength: limit
        })
      )
      writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })
    }
  }
}

if (import.meta.main) {
  const [action, path, previous, ...extra] = process.argv.slice(2)
  assert(
    path &&
      !extra.length &&
      (action === 'seed' || (action === 'capture' && !previous)),
    'Use seed <source> [last-export] or capture <new-file>'
  )
  const client = fixtureTransfer(process.env)
  if (action === 'seed') client.seed(path, previous)
  else client.capture(path)
  console.log('Verified lab SQLite transfer', action)
}
