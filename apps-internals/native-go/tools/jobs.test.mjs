import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  checkCapacity,
  checkProcessCapacity,
  labEndpoint
} from '../../../vx/tools/native-kit/testing/jobs.mjs'

test('lab endpoints stay private and require a valid port', () => {
  assert.equal(labEndpoint('127.0.0.1').port, 48781)
  assert.throws(() => labEndpoint('192.168.1.1', '0'))
  assert.throws(() => labEndpoint('203.0.113.1'))
})

test('lab process limits protect the cleanup path even when memory is available', () => {
  const run = (
    family,
    own,
    other = 0,
    soft = '1333',
    user = '1333',
    system = '2000'
  ) => {
    const readings = {
      'kern.maxproc': system,
      'kern.maxprocperuid': user,
      'ulimit -u': soft,
      'ruid=': '  501\n'.repeat(own) + '  0\n'.repeat(other)
    }
    return checkProcessCapacity(family, (...args) => readings[args.at(-1)], 501)
  }
  for (const family of ['iphone', 'ipad', 'duo']) {
    assert.throws(() => run(family, 1188), /145 free/)
    assert.equal(run(family, 1013), 320)
    assert.throws(() => run(family, 1000, 681), /319 free/)
    assert.throws(() => run(family, 1000, 0, '1319'), /319 free/)
    assert.throws(() => run(family, 1000, 0, 'unlimited', '1319'), /319 free/)
  }
  assert.equal(run('android', 1188), 145)
  assert.throws(() => run('android', 1302), /31 free/)
  assert.throws(() => run('iphone', 0, 12), /Missing operator/)
  assert.throws(() => run('iphone', 10, 4, 'unknown'), /Invalid process limit/)
  assert.throws(
    () =>
      checkProcessCapacity(
        'android',
        (...args) => (args.at(-1) === 'ruid=' ? '501\n?' : '1333'),
        501
      ),
    /Cannot read process counts/
  )
})

test('concurrent lab use protects the busy device, the target and memory headroom', () => {
  const phone = { udid: 'phone', state: 'Shutdown' }
  const duo = { udid: 'duo', state: 'Booted' }
  const memory = () => 'System-wide memory free percentage: 38%'
  checkCapacity([phone], 'phone', false, memory)
  checkCapacity([phone, duo], 'phone', true, memory)
  assert.throws(
    () => checkCapacity([phone, duo], 'duo', true, memory),
    /already in use/
  )
  assert.throws(() => checkCapacity([phone, duo], 'phone', false, memory))
  assert.throws(() => checkCapacity([phone, duo, duo], null, true, memory))
  assert.throws(() =>
    checkCapacity([phone, { ...duo, state: 'Booting' }], 'phone', true, memory)
  )
  for (const value of ['', 'System-wide memory free percentage: 25%'])
    assert.throws(
      () => checkCapacity([phone, duo], 'phone', true, () => value),
      /memory/
    )
})
