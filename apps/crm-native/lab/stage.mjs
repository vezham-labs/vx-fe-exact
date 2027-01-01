import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { sha } from '../../../vx/tools/native-kit/testing/android-probe.mjs'

// vx-bot/NOTE: Only test sources travel with the two compiler outputs.
// Source checkouts, TLS keys, app binaries and account data stay separate.
export const stageLab = (out, driver, key = 'crm') => {
  assert(['crm', 'playground'].includes(key))
  const lab =
    key === 'crm'
      ? 'apps/crm-native/lab/'
      : 'apps-internals/native-go/playground/'
  const root = resolve(import.meta.dirname, '../../..')
  const tools = 'apps-internals/native-go/tools/'
  const project = 'vx/tools/native/ios-draft/'
  const save = (name, bytes) => {
    const destination = join(out, name)
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
    writeFileSync(destination, bytes, { flag: 'wx', mode: 0o600 })
  }
  const copy = (source, name = source) =>
    save(name, readFileSync(join(root, source)))
  for (const f of [
    'ios-mini',
    'android-mini',
    'android-observe',
    'registered-check',
    'mobile-recovery'
  ])
    copy(tools + 'exact3/' + f + '.mjs')
  for (const f of ['ios-artifact', 'ios-probe', 'android-probe'])
    copy('vx/tools/native-kit/testing/' + f + '.mjs')
  copy(tools + 'lab/link.mjs')
  copy('vx/tools/native-kit/testing/jobs.mjs')
  for (const f of ['android-accessibility', 'exact3-payload'])
    copy('vx/tools/native-kit/' + f + '.mjs')
  for (const f of ['ios', 'android']) {
    copy('vx/tools/native-kit/testing/interaction-' + f + '.mjs')
    copy(lab + f + '.mjs', 'apps/' + key + '-native/lab/' + f + '.mjs')
  }
  for (const f of [
    'project.pbxproj',
    'xcshareddata/xcschemes/Observe.xcscheme'
  ])
    copy(project + 'Observe.xcodeproj/' + f)
  copy(lab + 'Observe.swift', project + 'Observe.swift')
  {
    const bytes = readFileSync(
      driver || join(root, 'vx/tools/native-kit/testing/duo/hinge_helper.m')
    )
    copy('vx/tools/native-kit/testing/duo/LICENSE')
    copy('vx/tools/native-kit/testing/duo/duo.mjs')
    assert.equal(
      sha(bytes),
      '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec'
    )
    save('vx/tools/native-kit/testing/duo/hinge_helper.m', bytes)
  }
}
