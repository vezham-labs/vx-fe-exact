import assert from 'node:assert/strict'
import { isAbsolute, join } from 'node:path'

import {
  bundle,
  exact,
  verifyAndroidKit
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import { verifyIosKit } from '../../../../vx/tools/native-kit/testing/ios-probe.mjs'

// vx-bot/NOTE: Trust the reviewed commit and two independent workflow logs.
// Neither an archive's own receipt nor a cached result is a trust anchor.
export const checkKits = ({
  VX_LAB_KITS: root,
  VX_LAB_COMMIT: commit,
  VX_XCODE_BUILD_ID: build,
  VX_IOS_RECEIPT_SHA256: iosReceipt,
  VX_ANDROID_RECEIPT_SHA256: androidReceipt
}) => {
  assert(root && isAbsolute(root), 'Use an absolute lab kit directory')
  assert.match(commit, /^[a-f0-9]{40}$/)
  const cloud = build === undefined ? undefined : { build, commit }
  const ios = verifyIosKit(join(root, 'ios'), iosReceipt, undefined, cloud)
  const android = verifyAndroidKit(join(root, 'android'), androidReceipt)
  for (const kit of [ios, android])
    assert.equal(kit.commit, commit, 'Kit does not match the reviewed commit')
  assert.notEqual(ios.runId, android.runId, 'Expected independent workflows')
  const run = ({ runId, attempt }, receipt) => ({ runId, attempt, receipt })
  return {
    scope: 'simulator-kit-integrity',
    bundle,
    engine: exact,
    commit,
    ios: {
      ...(cloud
        ? {
            provider: ios.provider,
            build: ios.build,
            workflow: ios.workflow,
            sdk: ios.sdk,
            xcode: ios.xcode,
            receipt: iosReceipt
          }
        : run(ios, iosReceipt)),
      executable: ios.executable,
      observer: ios.plugin
    },
    android: { ...run(android, androidReceipt), apk: android.sha256 }
  }
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(checkKits(process.env), null, 2))
  } catch {
    console.error(
      'Kit check failed. Verify the two kit folders, reviewed commit and independent receipt hashes.'
    )
    process.exitCode = 1
  }
}
