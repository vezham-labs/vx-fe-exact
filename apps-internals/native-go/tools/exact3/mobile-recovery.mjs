import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

import {
  sha,
  updates
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'

// vx-bot/NOTE: Only retry the same observation after a transport failure.
// Input, taps, preview application and the terminal shutdown report are never retried.
const transient = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ECONNREFUSED',
  'ERR_STREAM_PREMATURE_CLOSE'
])
export const recoverControl =
  (control, pause = wait) =>
  async (path, input) => {
    const n = input?.row?.status?.generation
    if (
      path !== '/advance' ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n >= updates.length
    )
      return control(path, input)
    const wire = JSON.stringify(input)
    for (let attempt = 0; ; attempt++) {
      try {
        return await control(path, JSON.parse(wire))
      } catch (error) {
        if (!transient.has(error.code) || attempt >= 3) throw error
        console.log('Reconnecting after', error.code, 'at observation', n)
        await pause(300 * 2 ** attempt)
      }
    }
  }

// vx-bot/NOTE: One response is retained only in this authenticated lab session.
// A retransmission must match the entire previous observation byte for byte.
export const handoff = (next, stress = false) => {
  let latest,
    interrupted,
    resumed = 0
  return async wire => {
    const hash = sha(wire)
    if (hash === latest?.hash) {
      if (hash === interrupted) resumed++
      return { reply: latest.reply, cached: true }
    }
    if (interrupted && !resumed)
      throw Error('Expected the exact interrupted observation')
    const input = JSON.parse(wire)
    const { report, ...reply } = await next(input)
    if (report) {
      if (stress) {
        assert(interrupted && resumed > 0, 'Missing reconnection proof')
        report.reconnect = { observation: 2, generation: 3, retries: resumed }
      }
      latest = undefined
      return { report, reply }
    }
    latest = { hash, reply }
    if (stress && input.row.status.generation === 2) {
      assert(!interrupted)
      interrupted = hash
      return { drop: true }
    }
    return { reply }
  }
}
