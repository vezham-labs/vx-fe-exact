import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { hash } from '../previews.mjs'
import { changes, describe, inputs, workspace } from '../sync.mjs'

const suites = {
  notes: [
    ['label=library.count', 'label=`Live ${library.count}`'],
    ['count: label(items.length)', 'count: label(items.length + 7)']
  ],
  reminders: [
    ['} left', '} open'],
    ['remaining: items.filter', 'remaining: 7 + items.filter']
  ],
  todos: [
    ['} left', '} pending'],
    ['items.reduce', '7 + items.reduce']
  ],
  'field-notes': [
    ['`${total.value}`', '`Edited ${total.value}`'],
    ['value + 1', 'value + 7']
  ]
}

export const fixture = (project = 'todos') => {
  assert(Object.hasOwn(suites, project))
  const { contract, rules } = inputs(project)
  assert(rules, 'Verification requires shared product rules')
  const copy = workspace(describe(project))
  const { source, close } = copy
  try {
    copy.apply({ ...changes(project), revision: 1 })
    const files = [contract, rules].map(file => join(source, file))
    const originals = files.map(f => readFileSync(f, 'utf8'))
    const replacements = suites[project].map(([before, after], i) => {
      assert.equal(
        originals[i].split(before).length,
        2,
        'Expected the unmodified ' + project + ' starter'
      )
      return originals[i].replace(before, after)
    })
    const versions = []
    const record = () =>
      versions.push({
        contract: hash(readFileSync(files[0])),
        shared: hash(readFileSync(files[1]))
      })
    record()
    return {
      source,
      close,
      versions,
      advance(n) {
        assert.equal(n, versions.length)
        assert(n >= 1 && n <= 3)
        if (n === 3)
          files.forEach((path, i) => writeFileSync(path, originals[i]))
        else writeFileSync(files[n - 1], replacements[n - 1])
        record()
        if (n === 3) assert.deepEqual(versions[3], versions[0])
      }
    }
  } catch (e) {
    close()
    throw e
  }
}
