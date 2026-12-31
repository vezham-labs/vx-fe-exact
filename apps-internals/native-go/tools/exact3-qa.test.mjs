import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

const read = path =>
  readFileSync(resolve(import.meta.dirname, '../../../.github/', path), 'utf8')
test('QA keeps package credentials in dependency setup and reporting rights out of tests', () => {
  const source = read('workflows/qa.yml')
  const { permissions, env, jobs } = parse(source)
  assert.deepEqual(permissions, { contents: 'read' })
  assert.equal(env.HEROUI_AUTH_TOKEN, undefined)
  const setup = read('actions/qa-install/action.yml')
  const install = parse(setup).runs.steps
  assert(!setup.includes('GITHUB_ENV'))
  const scoped = install.filter(step => step.env?.HEROUI_AUTH_TOKEN)
  assert.equal(scoped.length, 1)
  assert.equal(scoped[0].run, 'pnpm rebuild @heroui-pro/react')
  assert(
    install.some(
      step => step.run === 'pnpm install --frozen-lockfile --ignore-scripts'
    )
  )
  for (const step of [
    ...install,
    ...Object.values(jobs).flatMap(job => job.steps)
  ]) {
    if (step.uses && !step.uses.startsWith('./'))
      assert.match(step.uses, /@[0-9a-f]{40}$/)
  }
  for (const [name, job] of Object.entries(jobs)) {
    const report = ['summary', 'audit-summary'].includes(name)
    if (report) {
      assert.equal(job.permissions.contents, 'write')
      assert(
        !job.steps.some(
          step =>
            step.run ||
            step.uses.startsWith('actions/checkout@') ||
            step.uses.startsWith('./')
        )
      )
      assert(!JSON.stringify(job).includes('HEROUI_AUTH_TOKEN'))
      continue
    }
    assert.equal(job.permissions, undefined)
    const checkout = job.steps.find(step =>
      step.uses?.startsWith('actions/checkout@')
    )
    assert.equal(checkout.with['persist-credentials'], false)
    const credentialSteps = job.steps.filter(step =>
      JSON.stringify(step).includes('HEROUI_AUTH_TOKEN')
    )
    assert.equal(credentialSteps.length, 1)
    assert.equal(credentialSteps[0].uses, './.github/actions/qa-install')
  }
  const commands = jobs.tests.steps.map(step => step.run).join('\n')
  assert(commands.includes('native-go:test-host'))
  assert(commands.includes('VX_LAB_REGISTERED=reminders'))
  const report = jobs.audit.steps.find(step => step.id === 'report')
  assert.equal(report.with.path, 'test-output/audit/summary.json')
  assert.equal(jobs['audit-summary'].needs, 'audit')
  assert.equal(jobs['audit-summary'].steps[0].with.path, 'test-output/audit')
})

test('QA runs the portable Exact 3 recovery and measurement suites without optional steps', () => {
  const {
    jobs: { tests }
  } = parse(read('workflows/qa.yml'))
  assert.equal(tests.if, undefined)
  assert(!tests['continue-on-error'])
  for (const target of [
    'todos-native:test-exact3-migration',
    'notes-native:test-exact3-measure'
  ]) {
    const step = tests.steps.find(item =>
      item.run?.split('\n').includes('pnpm nx run ' + target + ' --skipNxCache')
    )
    assert(step, 'Missing QA target ' + target)
    assert.equal(step.if, undefined)
    assert.equal(step.shell, 'bash')
    assert(!step['continue-on-error'])
  }
  const setup = parse(read('actions/qa-install/action.yml')).runs.steps.find(
    item => item.uses?.startsWith('actions/setup-node@')
  )
  assert.equal(setup.with['node-version-file'], 'package.json')
  assert.equal(setup.with['node-version'], undefined)
})
