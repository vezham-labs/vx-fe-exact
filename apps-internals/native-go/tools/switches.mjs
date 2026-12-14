import assert from 'node:assert/strict'

export const simulatorFamily = (deviceType, requested = 'iphone') => {
  assert(
    ['iphone', 'ipad'].includes(requested),
    'Use VX_DEVICE_FAMILY=iphone or ipad'
  )
  const prefix = requested === 'ipad' ? 'iPad-' : 'iPhone-'
  assert(
    deviceType.startsWith('com.apple.CoreSimulator.SimDeviceType.' + prefix),
    'Selected simulator does not match VX_DEVICE_FAMILY=' + requested
  )
  return requested
}

export const checkSwitches = (
  report,
  { run, family, commit, binarySHA256, pid }
) => {
  assert(['iphone', 'ipad', 'mac'].includes(family))
  assert.match(run, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i)
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.match(binarySHA256, /^[a-f0-9]{64}$/)
  assert.equal(typeof report.system, 'string')
  assert(report.system.length > 0 && report.system.length < 256)
  const processID = pid ?? report.events[0].pid
  assert(Number.isSafeInteger(processID) && processID > 0)
  const expected = {
    run,
    family,
    commit,
    system: report.system,
    bundle: 'app.vezham.native.go',
    events: ['todos', 'inventory', 'todos'].map((project, index) => ({
      project,
      sequence: index + 1,
      sessions: 1,
      pid: processID,
      binarySHA256
    }))
  }
  assert.deepEqual(
    report,
    expected,
    'Expected three fresh boots in one unchanged Native Go process for this launch, device class and build'
  )
  return expected
}
