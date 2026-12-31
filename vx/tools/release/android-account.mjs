import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

import { stageAndroidAccount } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { apps, verifyNativeModules } from '../native-kit/exact3-payload.mjs'
import { stageCrm, stageNotes } from '../native-kit/exact3-stage.mjs'
import {
  androidAccountSchema,
  androidRehearsal
} from './exact3-android-evidence.mjs'

export const stageAndroidRelease = (product, dir) => {
  if (product === 'todos') return stageAndroidAccount(dir, androidRehearsal)
  if (product === 'crm') return stageCrm(dir, 'android')
  assert.equal(product, 'notes')
  stageNotes(dir, 'android')
}

// vx-bot/NOTE: Check compiled string markers independently of the staged sources. Scan all dex files, including secondary ones.
export const verifyAccountDex = (apk, entries) => {
  const required = new Set([
    ...Object.values(androidRehearsal),
    apps.todos.id + ':/oauth',
    'androidx.browser.auth.extra.LAUNCH_AUTH_TAB',
    'AndroidKeyStore'
  ])
  for (const { file, size } of entries) {
    if (!/^classes\d*\.dex$/.test(file)) continue
    const bytes = execFileSync('unzip', ['-p', apk, file], {
      maxBuffer: size + 1
    })
    assert.equal(bytes.length, size)
    assert(
      bytes.subarray(0, 4).equals(Buffer.from('dex\n')),
      'Expected packaged Android bytecode'
    )
    for (const item of required)
      if (bytes.includes(item + '\0')) required.delete(item)
    for (const item of [
      'Lexact/local/todo_store/Loopback;',
      '/__vx/todos/session',
      'alice/north',
      'bob/north'
    ])
      assert(
        !bytes.includes(item + '\0'),
        'Unexpected lab provider in Android bytecode'
      )
  }
  assert.deepEqual(
    [...required],
    [],
    'Standalone sign-in markers missing from APK'
  )
}

// vx-bot/NOTE: Bind the APK to the exact provider and operation schemas that passed the Contract suite.
export const accountBinding = metadata => {
  verifyNativeModules('todos', 'android', metadata)
  const enter = metadata.surface.entries.find(
    entry => entry.symbol_name === 'enter'
  ).target_schema_digest
  assert.equal(
    enter,
    androidAccountSchema,
    'Expected the standalone Android sign-in Contract'
  )
  return {
    settings: androidRehearsal,
    implementation: metadata.implementations[apps.todos.provider],
    enter
  }
}
