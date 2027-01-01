import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  bundle,
  exact,
  sha,
  target
} from '../../../vx/tools/native-kit/testing/android-probe.mjs'
import { iosTarget } from '../../../vx/tools/native-kit/testing/ios-probe.mjs'
import { checkKits } from './exact3/kit-check.mjs'

const fixture = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-lab-kits-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (family, file, value) => {
    mkdirSync(join(root, family), { recursive: true })
    writeFileSync(join(root, family, file), value)
    return sha(value)
  }
  const metadata = {
    format: 1,
    bundle,
    engine: exact,
    commit: 'a'.repeat(40),
    attempt: '1'
  }
  const ios = {
    ...metadata,
    target: iosTarget,
    runId: '123',
    executable: sha('app'),
    plugin: sha('plugin'),
    simulator: {
      files: sha('tree'),
      sha256: write('ios', 'simulator.zip', 'sim')
    },
    observer: {
      files: sha('tests'),
      sha256: write('ios', 'observer.zip', 'xct')
    }
  }
  const android = {
    ...metadata,
    target,
    runId: '456',
    sha256: write('android', 'native-go.apk', 'apk')
  }
  const env = () => ({
    VX_LAB_KITS: root,
    VX_LAB_COMMIT: metadata.commit,
    VX_IOS_RECEIPT_SHA256: write('ios', 'build.json', JSON.stringify(ios)),
    VX_ANDROID_RECEIPT_SHA256: write(
      'android',
      'build.json',
      JSON.stringify(android)
    )
  })
  return { android, ios, env, write }
}

test('paired simulator kit summaries contain only public build identities', t => {
  const { ios, android, env } = fixture(t)
  const inputs = env()
  const result = checkKits({
    ...inputs,
    VX_LAB_TLS: 'private',
    VX_LAB_TITLE: 'private'
  })
  assert.equal(result.ios.executable, ios.executable)
  assert.equal(result.ios.observer, ios.plugin)
  assert.equal(result.android.apk, android.sha256)
  assert.equal(result.scope, 'simulator-kit-integrity')
  const text = JSON.stringify(result)
  assert(!text.includes('private') && !text.includes(inputs.VX_LAB_KITS))
  assert.throws(() => checkKits({ ...inputs, VX_LAB_COMMIT: 'c'.repeat(40) }))
  assert.throws(() =>
    checkKits({
      ...inputs,
      VX_IOS_RECEIPT_SHA256: inputs.VX_ANDROID_RECEIPT_SHA256
    })
  )
  assert.throws(() =>
    checkKits({ ...inputs, VX_ANDROID_RECEIPT_SHA256: undefined })
  )
})

test('pairing an Apple build with Android requires a common reviewed revision', t => {
  const { ios, android, env } = fixture(t)
  const build = '502ca3ce-149b-4d1c-a36b-c888d68ed6dc'
  const pair = () => checkKits({ ...env(), VX_XCODE_BUILD_ID: build })
  assert.throws(pair)
  delete ios.runId
  delete ios.attempt
  Object.assign(ios, {
    build,
    scheme: 'ExactMacSecond',
    provider: 'xcode-cloud',
    workflow: 'a54aa9c9-cdb7-43f6-a43b-5e72896d0d91',
    product: '7bb5890b-e162-404f-b41d-ec2de6ee3d5b',
    xcode: '27C47',
    sdk: '27.3'
  })
  assert.throws(() => checkKits(env()))
  const record = pair()
  assert.equal(record.ios.build, build)
  assert.equal(record.ios.provider, 'xcode-cloud')
  assert.equal(record.android.runId, android.runId)
  assert(!('runId' in record.ios))
  android.commit = 'b'.repeat(40)
  assert.throws(pair, /reviewed commit/)
})

test('valid individual receipts cannot mix revisions or reuse one workflow', t => {
  const { ios, android, env, write } = fixture(t)
  android.commit = 'b'.repeat(40)
  assert.throws(() => checkKits(env()), /reviewed commit/)
  android.commit = ios.commit
  android.runId = ios.runId
  assert.throws(() => checkKits(env()), /independent workflows/)
  android.runId = '789'
  const valid = env()
  checkKits(valid)
  write('ios', 'observer.zip', 'different')
  assert.throws(() => checkKits(valid))
})
