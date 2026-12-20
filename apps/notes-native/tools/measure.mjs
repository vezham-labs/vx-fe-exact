import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { release, tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'

const input = key => {
  const value = process.env[key]
  assert(
    value && isAbsolute(value),
    'Set ' + key + ' to a trusted absolute path'
  )
  return realpathSync(value)
}
const digest = file =>
  createHash('sha256').update(readFileSync(file)).digest('hex')
const id = 'app.vezham.notes'
const grant = 'sqlite.open app:/data/notes.db'
const app = input('NOTES_MAC_APP')
const baker = input('NOTES_MAC_BAKER')
execFileSync('codesign', ['--verify', '--strict', '--deep', app])
const receipt = JSON.parse(
  readFileSync(join(app, 'Contents/Resources/receipt.json'), 'utf8')
)
assert.equal(receipt.app.id, id)
assert.equal(receipt.platform, 'macos')
assert.equal(receipt.target, 'aarch64-apple-darwin')
assert.equal(receipt.build.trust, 'development')
assert.equal(receipt.build.compat.inputs.grantCeiling, grant)
assert.equal(receipt.build.backendOrigin, null)
const exe = join(app, 'Contents/MacOS/Vezham Notes')
const body = 'A synthetic meeting note for the release pilot. '.repeat(6)
const edit = ' measure editor input time '
const p95 = values =>
  Math.round(values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1])

const seed = (path, count) => {
  const db = new DatabaseSync(path)
  try {
    const items = Array.from({ length: count }, (_, i) => ({
      id: i + 1,
      version: i + 1,
      title: 'Workshop ' + (i + 1),
      body,
      folder: 'Project ' + (i % 10),
      pinned: false,
      trashed: false
    }))
    db.exec(
      'CREATE TABLE notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL)'
    )
    db.prepare('INSERT INTO notebook (id,body) VALUES (1,?)').run(
      JSON.stringify({ revision: count, items })
    )
  } finally {
    db.close()
  }
}
const verify = (path, count) => {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const saved = JSON.parse(
      db.prepare('SELECT body FROM notebook WHERE id = 1').get().body
    )
    assert.equal(saved.revision, count + 1)
    assert.equal(saved.items.length, count)
    const edited = saved.items.find(n => n.id === 1)
    assert(edited, 'Missing edited note after reopening the notebook')
    assert.equal(edited.body, body + edit)
  } finally {
    db.close()
  }
}

const control = (nodes, key) => {
  const match = nodes.find(n => !n.inactive && n.props?.testId === key)
  assert(match, 'Missing control ' + key)
  return match
}

const exercise = async (count, ask, start) => {
  const tree = async () => (await ask({ op: 'tree' })).nodes
  const settle = async () =>
    assert.equal((await ask({ op: 'clock', data: true })).settled, true)
  assert.equal((await ask()).ready, true)
  await settle()
  const readyMs = Math.round(performance.now() - start)
  const first = await tree()
  assert.equal(control(first, 'count').props.text, count + ' notes')
  const id = control(first, 'note-list').id
  const layout = async () =>
    (await ask({ op: 'layout' })).nodes.find(n => n.id === id)
  const initial = await layout()
  assert.equal(initial.sy, 0)
  assert(initial.ry > 0)
  const wheel = []
  const input = []
  const mounted = nodes =>
    nodes.filter(n => n.props?.testId?.startsWith('edit-')).length
  const initialRows = mounted(first)
  assert(initialRows > 0 && initialRows < count, 'Expected a window of rows')
  control(first, 'edit-' + count)
  const scroll = async distance => {
    const before = performance.now()
    const moved = await ask({ op: 'tap', id, wheel: [0, distance] })
    wheel.push(performance.now() - before)
    assert.equal(moved.inputPath, 'NSApplication.sendEvent')
    assert.equal(moved.tapped, id)
    assert.deepEqual(moved.wheel, [0, distance])
    return moved.wheel[1]
  }
  // vx-bot/NOTE: Wait for each AppKit acknowledgement before advancing the scroll distance.
  const jump = Math.ceil(initial.ry / 20)
  let remaining = initial.ry
  while (remaining > 0) remaining -= await scroll(jump)
  // vx-bot/NOTE: The final jump covers any change in estimated heights.
  await scroll(Math.ceil(initial.ry))
  const end = await layout()
  assert(
    Math.abs(end.scrollGeometry.presented.sy - end.ry) < 1,
    'Did not reach the end'
  )
  const last = await tree()
  assert(mounted(last) < count)
  await ask({ op: 'tap', id: control(last, 'edit-1').id })
  const editor = await tree()
  const field = control(editor, 'body')
  assert.equal(field.props.value, body)
  let text = body
  for (const char of edit) {
    text += char
    const before = performance.now()
    await ask({ op: 'type', id: field.id, text })
    input.push(performance.now() - before)
  }
  assert.equal(control(await tree(), 'body').props.value, text)
  const before = performance.now()
  await ask({ op: 'tap', id: control(editor, 'save').id })
  await settle()
  const saveMs = Math.round(performance.now() - before)
  return {
    count,
    readyMs,
    initialRows,
    finalRows: mounted(last),
    wheelP95Ms: p95(wheel),
    inputP95Ms: p95(input),
    saveMs
  }
}

const measure = async (root, plan, count) => {
  const home = mkdtempSync(join(root, 'home-'))
  const data = join(home, 'Library/Caches/exact', id, 'agent/bench/data')
  mkdirSync(data, { recursive: true })
  const file = join(data, 'notes.db')
  seed(file, count)
  const start = performance.now()
  const child = spawn('/usr/bin/time', ['-l', exe], {
    cwd: home,
    env: {
      PATH: process.env.PATH,
      HOME: home,
      TMPDIR: home,
      LC_ALL: 'C',
      EXACT_AGENT: '1',
      EXACT_PLAN: plan,
      EXACT_AGENT_STORAGE: 'bench',
      EXACT_FEEDBACK: '0'
    },
    timeout: 90000
  })
  const closed = once(child, 'close')
  let report = ''
  child.stderr.on('data', bytes => {
    report += bytes
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const ask = async request => {
    if (request) child.stdin.write(JSON.stringify(request) + '\n')
    const { done, value } = await lines.next()
    assert(!done, 'Notes closed early ' + report.slice(-512))
    const answer = JSON.parse(value)
    assert(!answer.error, answer.error)
    return answer
  }
  let row
  try {
    row = await exercise(count, ask, start)
  } finally {
    child.stdin.end()
    await closed
  }
  assert.equal(child.exitCode, 0, report)
  verify(file, count)
  const peak = report.match(/(\d+)\s+maximum resident set size/)
  assert(peak, 'Missing peak RSS')
  return { ...row, peakMiB: Math.round(Number(peak[1]) / 1048576) }
}

const root = mkdtempSync(join(tmpdir(), 'vx-notes-mac-'))
try {
  const source = join(import.meta.dirname, '..')
  const out = join(root, 'plan')
  execFileSync(
    baker,
    [source, '--out', out, '--platform', 'macos', '--target', receipt.target],
    { cwd: source, timeout: 90000, stdio: ['ignore', 'ignore', 'inherit'] }
  )
  const meta = JSON.parse(readFileSync(join(out, 'app.module.json'), 'utf8'))
  const plan = join(out, 'app.plan')
  assert.equal(meta.appId, id)
  assert.equal(meta.backendOrigin, null)
  assert.equal(meta.grants, grant)
  assert.equal(meta.plan.sha256, digest(plan))
  assert.equal(meta.module.sha256, digest(join(out, 'app.hbc')))
  console.log(
    JSON.stringify({
      darwin: release(),
      host: digest(exe),
      compiler: digest(baker),
      plan: meta.plan.sha256,
      module: meta.module.sha256
    })
  )
  for (const count of [100, 1000, 1000, 1000])
    console.log(JSON.stringify(await measure(root, plan, count)))
} finally {
  rmSync(root, { recursive: true, force: true })
}
