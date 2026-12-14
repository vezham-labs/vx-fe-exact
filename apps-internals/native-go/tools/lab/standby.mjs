import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { labEndpoint, validateJob } from './jobs.mjs'
import { connection } from './link.mjs'

const env = process.env
const { address, port } = labEndpoint(env.VX_LAB_ADDRESS, env.VX_LAB_PORT)
assert(
  env.VX_LAB_KITS && env.VX_LAB_TLS,
  'Set VX_LAB_KITS and VX_LAB_TLS on the simulator Mac'
)
const { control } = connection(env.VX_LAB_TLS, address, port)
let active,
  stopped = false,
  last
const stop = () => {
  stopped = true
  if (active && active.exitCode === null && !active.signalCode)
    active.kill('SIGINT')
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, stop)
console.log(
  'Waiting for one trusted Nx preview at a time. Control-C ends this lab session.'
)
while (!stopped) {
  let job
  try {
    job = await control('/job')
  } catch (error) {
    if (
      ![
        'ECONNREFUSED',
        'ECONNRESET',
        'ETIMEDOUT',
        'EHOSTUNREACH',
        'ENETUNREACH'
      ].includes(error.code)
    )
      throw error
  }
  if (job && !stopped && job.id !== last) {
    validateJob(job, env.VX_LAB_KITS)
    last = job.id
    console.log('Launching', job.family, job.project, job.mode)
    active = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('./mini.mjs', import.meta.url)),
        job.family,
        job.run,
        job.digest,
        address,
        String(port),
        job.id,
        job.project
      ],
      {
        env: { ...env, VX_LAB_VERIFY: job.mode === 'verify' ? '1' : '0' },
        stdio: 'inherit'
      }
    )
    const [code] = await once(active, 'exit')
    active = undefined
    if (code && !stopped) {
      console.error(
        'Preview failed. Check the simulator and start a fresh Nx run.'
      )
      await control('/failed', { id: job.id }).catch(() => undefined)
    }
  }
  if (!stopped) await delay(1500)
}
