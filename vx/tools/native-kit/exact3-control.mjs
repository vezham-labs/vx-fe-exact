import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// vx-bot/NOTE: The Exact 3 development host accepts one JSON command per private Unix socket connection.
const request = async (path, command) => {
  const socket = createConnection(path)
  socket.setTimeout(15000, () =>
    socket.destroy(new Error('Mac control timeout'))
  )
  socket.setEncoding('utf8')
  try {
    await once(socket, 'connect')
    socket.write(JSON.stringify(command) + '\n')
    let text = ''
    for await (const chunk of socket) text += chunk
    const reply = JSON.parse(text)
    assert.equal(reply.ok, true, command.op + ': ' + (reply.error ?? 'refused'))
    return reply
  } finally {
    socket.destroy()
  }
}

const stop = async (child, exit, send, foreground) => {
  if (child.exitCode === null && child.signalCode === null) {
    const deadline = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null)
        if (foreground) child.kill('SIGKILL')
        else process.kill(-child.pid, 'SIGKILL')
    }, 5000)
    try {
      await send('close').catch(() => undefined)
      await exit
    } finally {
      clearTimeout(deadline)
    }
  }
  await exit
}

export const withMacControl = async (
  folder,
  binary,
  extra,
  run,
  { foreground = false } = {}
) => {
  const path = join(folder, 'control')
  assert(
    Buffer.byteLength(path) < 104,
    'Use a shorter private directory for the Mac control socket'
  )
  const report = join(folder, 'time.txt')
  const start = performance.now()
  // vx-bot/NOTE: Keep a visible app in the task's process group so Ctrl+C
  // also terminates it when Nx exits before the JavaScript cleanup handler.
  const child = spawn(
    foreground ? binary : '/usr/bin/time',
    [
      ...(foreground ? [] : ['-l', '-o', report, binary, '--exact-background']),
      '--exact-control-socket',
      path
    ],
    {
      cwd: folder,
      detached: !foreground,
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        PATH: process.env.PATH,
        HOME: folder,
        CFFIXED_USER_HOME: folder,
        TMPDIR: folder,
        LC_ALL: 'C',
        EXACT_FEEDBACK: '0',
        ...extra
      }
    }
  )
  await once(child, 'spawn')
  const exit = once(child, 'close')
  const send = (op, args = {}) => request(path, { op, ...args })
  const waitFor = async (expected, timeout = 30000) => {
    const until = performance.now() + timeout
    for (;;) {
      const { texts } = await send('show')
      if (expected.every(text => texts.includes(text))) return texts
      assert(
        performance.now() < until,
        'Mac did not show ' +
          JSON.stringify(expected) +
          '; saw ' +
          JSON.stringify(texts.slice(0, 8))
      )
      await delay(10)
    }
  }
  let result
  try {
    for (;;) {
      try {
        assert.equal((await send('ping')).host, 'macos')
        break
      } catch (error) {
        if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error
        assert(
          child.exitCode === null &&
            child.signalCode === null &&
            performance.now() - start < 30000,
          'Mac control unavailable'
        )
        await delay(10)
      }
    }
    result = await run({ send, waitFor, start })
  } finally {
    await stop(child, exit, send, foreground)
  }
  if (foreground && ['SIGINT', 'SIGTERM', 'SIGHUP'].includes(child.signalCode))
    return result
  assert.equal(child.exitCode, 0, 'Mac client failed')
  if (foreground) return result
  const peak = readFileSync(report, 'utf8').match(
    /(\d+)\s+maximum resident set size/
  )
  assert(peak && Number(peak[1]) > 0, 'Missing macOS peak RSS')
  return { ...result, peakRssBytes: Number(peak[1]) }
}
