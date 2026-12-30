import assert from 'node:assert/strict'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const sequence = [0, 130, 180, 0]
const sourceSHA =
  '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec'

// vx-bot/NOTE: Use the simulator driver from the pinned Exact checkout. No app target links this tool.
export const hinge = ({ cli, sim, hash, scratch, udid }) => {
  const source = fileURLToPath(new URL('./hinge_helper.m', import.meta.url))
  assert.equal(hash(source), sourceSHA, 'Unexpected Exact hinge driver')
  const file = join(scratch, 'hinge_helper')
  cli(
    'xcrun',
    '-sdk',
    'iphonesimulator',
    'clang',
    '-arch',
    'arm64',
    '-mios-simulator-version-min=17.0',
    '-O2',
    '-fobjc-arc',
    '-DEXACT_AGENT',
    '-framework',
    'CoreMotion',
    '-framework',
    'Foundation',
    '-framework',
    'IOKit',
    '-framework',
    'CoreFoundation',
    '-o',
    file,
    source
  )
  cli('codesign', '-f', '-s', '-', file)
  return angle => {
    assert(sequence.includes(angle))
    const reading = sim('spawn', udid, file, 'fold', String(angle))
    assert(reading && Number.isFinite(Number(reading)), 'No hinge reading')
    return Number(reading)
  }
}

const matches = ({ angle, inner, ready, posture, segments }, requested) => {
  const middle = requested === 130
  return (
    Number.isFinite(angle) &&
    ready === true &&
    inner === requested > 0 &&
    (middle ? angle > 1 && angle < 179 : Math.abs(angle - requested) < 1) &&
    posture === (middle ? 'folded' : 'continuous') &&
    segments === (middle ? 2 : 1)
  )
}

export const checkFolds = poses => {
  assert.deepEqual(
    poses.map(p => p.requested),
    sequence,
    'Missing Duo transitions'
  )
  for (const pose of poses) {
    assert(matches(pose, pose.requested), 'Unexpected Duo posture')
    assert(Number.isFinite(pose.width) && pose.width > 0)
    assert.equal(typeof pose.accessibilityTextSize, 'boolean')
    assert.equal(pose.split, pose.width >= 620 && !pose.accessibilityTextSize)
    assert(pose.draftRetained === true && pose.saveEnabled === true)
  }
  assert.equal(poses.at(-1).width, poses[0].width)
  assert(poses[2].width > poses[0].width, 'Inner display did not expand')
}

export const verifyFolds = async ({ fold, ask, sample, check }) => {
  const poses = []
  try {
    for (const requested of sequence) {
      check()
      fold(requested)
      let pose
      for (let i = 0; i < 80; i++) {
        check()
        if (i) await delay(125)
        const { angle, inner, ready } = await ask({
          op: 'layout',
          simulatorRotation: true
        })
        const { env } = await ask({ op: 'layout' })
        pose = {
          requested,
          angle,
          inner,
          ready,
          posture: env?.['device-posture'],
          segments:
            env?.['horizontal-viewport-segments'] *
            env?.['vertical-viewport-segments']
        }
        if (matches(pose, requested)) break
      }
      assert(
        matches(pose, requested),
        'Duo did not settle ' + JSON.stringify(pose)
      )
      const layout = await sample()
      poses.push({ ...pose, ...layout, draftRetained: true, saveEnabled: true })
      console.log(
        'Duo editor',
        requested,
        pose.angle,
        pose.posture,
        layout.width
      )
    }
    checkFolds(poses)
    return poses
  } finally {
    if (poses.length !== sequence.length) fold(0)
  }
}
