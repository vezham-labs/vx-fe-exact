import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

import { inputs, pair } from './inputs.mjs'
import { exchange } from './transfer.mjs'
import { receive } from './verify.mjs'

const { values } = parseArgs({
  options: {
    product: { type: 'string' },
    plan: { type: 'boolean' },
    manual: { type: 'boolean' },
    'verify-only': { type: 'boolean' }
  }
})
const { row, react } = pair(values.product)
const job = await inputs(row)
console.log(
  row.name,
  '·',
  row.applicationId,
  '·',
  job.info.tests.length,
  'Contract cases'
)
console.log(
  react
    ? 'Ark · ' + react.name
    : 'Native only · no sibling React app. Create it with @vx-cli/react.'
)
if (values.plan) {
  console.log(
    'Exact',
    job.info.sdk,
    '\nInputs',
    job.info.inputs,
    Object.keys(job.files)
  )
} else {
  const dir = mkdtempSync(join(tmpdir(), 'vx-rex-'))
  const clean = () => rmSync(dir, { recursive: true, force: true })
  process.once('exit', clean)
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => process.exit(1))
  const report = await exchange(job, dir, values.manual)
  const app = receive(dir, report, job.info)
  process.off('exit', clean)
  clean()
  if (!values['verify-only']) {
    const { review } = await import('./open.mjs')
    await review(app, react, row)
  }
}
