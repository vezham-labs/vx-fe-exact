import assert from 'node:assert/strict'
import { isIPv4 } from 'node:net'

const standardFamilies = Object.freeze(['iphone', 'ipad', 'android'])
export const labFamilies = Object.freeze([...standardFamilies, 'duo'])
export const isFamily = value => labFamilies.includes(value)
export const duo = Object.freeze({
  model: 'iPhone Duo',
  runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-3',
  deviceType: 'com.apple.CoreSimulator.SimDeviceType.iPhone-Duo'
})
export const checkDuoReport = ({ model, runtime, deviceType }) =>
  assert.deepEqual(
    { model, runtime, deviceType },
    duo,
    'Unexpected Duo simulator'
  )

export const labEndpoint = (address, rawPort = '48781') => {
  assert(
    isIPv4(address) &&
      /^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|127\.0\.0\.1$)/.test(
        address
      ),
    'Set VX_LAB_ADDRESS to the private address of the developer Mac'
  )
  const port = Number(rawPort)
  assert(
    Number.isInteger(port) && port > 1023 && port <= 65535,
    'Invalid VX_LAB_PORT'
  )
  return { address, port }
}
// vx-bot/NOTE: Even with free RAM, CoreSimulator can exhaust the operator's process allowance and strand a booted device.
export const checkProcessCapacity = (family, cli, uid) => {
  assert(isFamily(family))
  const readLimit = value => {
    assert(
      /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)),
      'Invalid process limit'
    )
    return Number(value)
  }
  const system = readLimit(cli('/usr/sbin/sysctl', '-n', 'kern.maxproc'))
  const user = readLimit(cli('/usr/sbin/sysctl', '-n', 'kern.maxprocperuid'))
  const soft = cli('/bin/zsh', '-fc', 'ulimit -u')
  const limit = soft === 'unlimited' ? user : Math.min(user, readLimit(soft))
  // vx-bot/NOTE: Count real UIDs like ps -U. Simulator helpers can run with another effective UID.
  const owners = cli('/bin/ps', '-axo', 'ruid=').trim().split(/\s+/)
  assert(
    owners.every(x => /^\d+$/.test(x)),
    'Cannot read process counts'
  )
  const own = owners.filter(x => Number(x) === uid).length
  assert(own > 0, 'Missing operator process count')
  const free = Math.min(system - owners.length, limit - own)
  // vx-bot/NOTE: Apple boots host processes for simulator services. Android runs them in the emulator.
  const minimum = family === 'android' ? 32 : 320
  assert(
    free >= minimum,
    'Wait for more process slots on the simulator Mac (' +
      free +
      ' free, ' +
      minimum +
      ' needed)'
  )
  return free
}

// vx-bot/NOTE: Share an idle target with one unrelated Apple session only when the lab operator opts in.
export const checkCapacity = (list, target, shared, pressure) => {
  const active = list.filter(x => x.state !== 'Shutdown')
  if (target)
    assert(
      list.some(x => x.udid === target && x.state === 'Shutdown'),
      'The requested simulator is already in use'
    )
  if (!active.length) return
  assert(
    shared && active.length === 1 && active[0].state === 'Booted',
    'Another simulator is running or changing state'
  )
  const free = Number(
    pressure().match(/System-wide memory free percentage:\s*(\d+)%/)?.[1]
  )
  assert(
    Number.isFinite(free) && free >= 30 && free <= 100,
    'Wait for more free memory on the simulator Mac'
  )
}
