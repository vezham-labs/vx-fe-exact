import assert from 'node:assert/strict'
import test from 'node:test'

import { hash } from '../native-kit/exact3-payload.mjs'
import { checkTrial } from './recovery-trial.mjs'

const kit = hash('archive')
const products = ['todos', 'notes', 'crm']
const client = (product, version) => ({
  product,
  version,
  sha256: hash(product + version)
})
const packages = products.flatMap(product =>
  ['current', 'previous'].map(v => client(product, v))
)
const fixture = family => {
  const android = family === 'android'
  const identity = {
    target: android ? 'android' : 'ios',
    commit: 'a'.repeat(40)
  }
  const checks = []
  const report = {
    family,
    kit,
    platform: android
      ? { abi: 'arm64-v8a', model: 'Medium_Phone_API_36.1', api: '36' }
      : {
          type:
            family === 'duo'
              ? 'iPhone-Duo'
              : family === 'ipad'
                ? 'iPad-Pro'
                : 'iPhone-17-Pro',
          version: '27-3',
          observer: hash('observer')
        },
    source: identity.commit,
    provider: { ...identity },
    completedAt: '2027-01-01T00:00:00.000Z',
    checks
  }
  const review = () => checkTrial(report, { identity, packages }, family, kit)
  let pid = 100
  const append = (product, phase, method, detail = {}) => {
    const record = {
      ...client(product, phase === 'older' ? 'previous' : 'current'),
      phase,
      pid: ++pid
    }
    if (!android) Object.assign(record, { method, width: 400 }, detail)
    checks.push(record)
  }
  for (const [product, name] of [
    ['todos', 'Todos'],
    ['notes', 'Notes']
  ]) {
    for (const step of ['Seed', 'Older', 'Return'])
      append(product, step.toLowerCase(), 'test' + name + step, {
        closedSHA256: hash(step)
      })
  }
  append('crm', 'seed', 'testCrmSeed', { storedDraft: true })
  append('crm', 'older', 'testCrmOlder', { storedDraft: true })
  append('crm', 'return', 'testCrmReturn', family === 'duo' ? { angle: 0 } : {})
  if (!android) {
    const last = checks.at(-1)
    if (family === 'duo')
      for (const angle of [130, 180, 0])
        checks.push({
          ...last,
          method: 'testCrmFold',
          angle,
          width: angle === 0 ? 400 : 810
        })
    checks.push({
      ...last,
      angle: undefined,
      method: 'testCrmDiscard',
      storedDraft: false
    })
    append('crm', 'reopen', 'testCrmReopen', { storedDraft: false })
  }
  return { report, review }
}

for (const [family, total] of [
  ['iphone', 11],
  ['ipad', 11],
  ['duo', 14],
  ['android', 9]
]) {
  test(
    'recovery report binds all ' + family + ' launches to the verified pair',
    () => {
      const { review } = fixture(family)
      assert.equal(review().checks, total)
      assert.equal(review().launches, family === 'android' ? 9 : 10)
      for (const change of [
        r => {
          r.provider.commit = 'b'.repeat(40)
        },
        r => {
          r.kit = hash('other')
        },
        r => {
          r.checks[0].sha256 = r.checks[1].sha256
        },
        r => {
          r.checks[1].pid = r.checks[0].pid
        },
        r => {
          r.checks[2].phase = 'seed'
        },
        r => {
          r.checks.pop()
        },
        r => {
          r.checks.reverse()
        },
        r => {
          r.checks.push(r.checks[1])
        }
      ]) {
        const bad = fixture(family)
        change(bad.report)
        assert.throws(bad.review)
      }
    }
  )
}

test('Duo retains its CRM process across folds, widens, closes and discards only the draft', () => {
  for (const change of [
    rows => {
      rows[0].closedSHA256 = undefined
    },
    rows => {
      rows[7].storedDraft = false
    },
    rows => {
      rows[9].angle = 180
    },
    rows => {
      rows[10].width = 400
    },
    rows => {
      rows[10].pid++
    },
    rows => {
      rows[11].width = 810
    },
    rows => {
      rows.at(-1).storedDraft = true
    }
  ]) {
    const { report, review } = fixture('duo')
    change(report.checks)
    assert.throws(review)
  }
})
