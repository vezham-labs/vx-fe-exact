import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { defaultDue, people, sections, states } from '@vx/playground'
import { titleLimit } from '@vx/playground/save'

// vx-bot/NOTE: Exact stages a self-contained Contract and one TypeScript entry
// for both the offline preview and Native Go. Keep all fixtures in the web-neutral package.
const q = value => JSON.stringify(value)
const local = ({ en, ta }) => `(ta ? ${q(ta)} : ${q(en)})`
const options = items =>
  items
    .map(({ id, label }) => `Option(id=${q(id)}, label=${local(label)})`)
    .join(', ')
const choose = field =>
  states.reduceRight(
    (tail, state) =>
      tail
        ? `(mode == ${q(state.id)} ? ${field(state)} : ${tail})`
        : field(state),
    ''
  )
const names = people.map(person => 'person' + person.id)
const fixtures = [
  `derive examples = [${options(sections)}]`,
  `derive states = [${options(states)}]`,
  ...states.map(
    ({ id, title, detail, actionLabel }) =>
      `derive ${id}State = Feedback(title=${local(title)}, detail=${local(detail)}, actionLabel=${local(actionLabel)})`
  ),
  `derive feedback = ${choose(state => state.id + 'State')}`,
  `derive recovery = ${choose(state => q(state.next))}`,
  ...people.map(
    ({ id, name, role }) =>
      `derive person${id} = Person(id=${id}, name=${q(name)}, role=${local(role)})`
  ),
  `derive people = reversed ? [${names.toReversed().join(', ')}] : [${names.join(', ')}]`
].join('\n  ')

export const playgroundSources = template => {
  const marker = '// @vx/playground examples'
  assert.equal(template.split(marker).length, 2)
  return {
    'app.contract': template
      .replace(marker, () => fixtures)
      .replaceAll('DEFAULT_DUE', q(defaultDue))
      .replaceAll(/\bTITLE_LIMIT\b/g, String(titleLimit))
      .replaceAll('ACCOUNT_NAME', q(people[1].name)),
    // vx-bot/NOTE: Exact permits only the Contract's declared mutation as a public export.
    'app.ts': readFileSync(
      new URL(import.meta.resolve('@vx/playground/save')),
      'utf8'
    ).replace('export const titleLimit', 'const titleLimit')
  }
}
