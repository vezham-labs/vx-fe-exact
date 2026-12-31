import assert from 'node:assert/strict'
import { test } from 'node:test'

import { hash } from '../native-kit/exact3-payload.mjs'
import { draftStats, frameTimes, observeDraft } from './android-draft.mjs'

const bundle = 'app.vezham.notes.exact3'
const seedSHA256 = hash('seed')
const record = () => ({
  bundle,
  product: 'notes',
  seedSHA256,
  launches: [1, 2, 3].map(i => ({
    label: 'draft-' + i,
    pid: String(123 + i),
    am: [
      'Status: ok',
      'LaunchState: COLD',
      'Activity: ' + bundle + '/exact.android.ExactActivity',
      'TotalTime: 200',
      'Complete'
    ].join('\n'),
    dispatchMs: 100 + i,
    readbackMs: 2500 + i,
    before: false,
    after: true,
    draft: 'Vezham draft',
    action: 'Save',
    rss: [45000, 56000, 57000 + i],
    screens: ['start', 'editor', 'focus', 'filled'].map(hash),
    closedSHA256: seedSHA256,
    frames: [[String(100 * i), String(100 * i + 1000000 * i)]]
  }))
})

test('Android draft separates ADB dispatch, readback, memory and completed frames', () => {
  const r = record()
  assert.deepEqual(draftStats(r), {
    trials: 3,
    medianAdbMs: 102,
    medianReadbackMs: 2502,
    maxObservedRssKiB: 57003,
    frames: 3,
    frameP95Ms: 3
  })
  for (const item of r.launches) item.frames = []
  assert.equal(draftStats(r).frameP95Ms, null)
})

test('ignore flagged, unfinished and invalid gfxinfo frames', () => {
  const output = [
    'header',
    '---PROFILEDATA---',
    'Flags,FrameCompleted,IntendedVsync,',
    '0,2220,1500,',
    '1,3050,2050,',
    '0,9223372036854775807,4000,',
    '0,800,900,',
    '---PROFILEDATA---'
  ].join('\n')
  assert.deepEqual(frameTimes(output), [['1500', '2220']])
})

test('Android rejects missing launches, stale UI, duplicate PIDs and changed storage', () => {
  const r = record()
  assert.throws(() => draftStats({ ...r, launches: r.launches.slice(1) }))
  for (const change of [
    { pid: '124' },
    { am: 'Warm' },
    { label: 'draft-1' },
    { dispatchMs: NaN },
    { readbackMs: 2 },
    { action: 'Add' },
    { draft: 'Vezham' },
    { before: true },
    { after: false },
    { closedSHA256: hash('different') },
    { screens: Array(4).fill(hash('same')) },
    { frames: [['12', '0']] },
    { rss: [0, 500, 999] }
  ]) {
    const report = record()
    Object.assign(report.launches[1], change)
    assert.throws(() => draftStats(report))
  }
})
test('the Android driver refuses to type into a background or replaced app', async () => {
  const run = (pid, resumed) =>
    observeDraft({
      bundle,
      product: 'notes',
      pid: '123',
      own: () => true,
      adb: () => assert.fail('Must stop before reading a different app'),
      sh: cmd =>
        cmd === 'pidof' ? pid : 'topResumedActivity: ' + resumed + '/Example'
    })
  await assert.rejects(run('123', 'other.app'), /Wrong resumed activity/)
  await assert.rejects(run('124', bundle), /strictly equal/)
})

test('the Android driver verifies the focused field and enabled action after typing', async () => {
  const received = []
  const node = (text, attrs = '') =>
    '<node text="' +
    text +
    '" package="' +
    bundle +
    '" bounds="[10,10][90,90]" ' +
    attrs +
    '/>'
  const field = 'class="android.widget.EditText" focused="true"'
  const trees = [
    ['1 note', 'Vezham Notes', 'On this device', 'New note']
      .map(label => node(label))
      .join(''),
    node('New note') + node('Title'),
    node('Title', field) + node('Save', 'enabled="false"'),
    node('Vezham draft', field) + node('Save', 'enabled="true"')
  ]
  const r = await observeDraft({
    bundle,
    product: 'notes',
    pid: '123',
    own: () => true,
    adb: () => trees.shift(),
    sh: (op, ...args) => {
      if (op === 'pidof') return '123'
      if (op === 'input') received.push(args)
      if (args[0] === 'activity')
        return 'topResumedActivity: ' + bundle + '/Example'
      if (args[0] === 'meminfo')
        return 'MEMINFO in pid 123 [' + bundle + '] TOTAL RSS: 3012'
      return ''
    }
  })
  assert.deepEqual(received, [
    ['tap', '50', '50'],
    ['tap', '50', '50'],
    ['text', 'Vezham%sdraft']
  ])
  assert.equal(r.draft, 'Vezham draft')
  assert.deepEqual(r.rss, [3012, 3012, 3012])
  assert.equal(r.after, true)
})
