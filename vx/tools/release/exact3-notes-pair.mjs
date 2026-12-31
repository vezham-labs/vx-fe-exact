import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'

import { hash } from '../native-kit/exact3-payload.mjs'
import { verifyNotesLaunches } from '../native-kit/exact3-probes.mjs'
import { compare, readPair, serializeReport } from './exact3-evidence.mjs'

// vx-bot/NOTE: Pin the full private restore client as well as the executable used for the ba7ef177 recovery.
export const restoreClient = {
  bundle: 'be7bff82060f6c636a574b249682249d27b9871cf45a80c292a5a96395d0268f',
  executable: 'cf9410ae0841ba1538d0edcaca504969ab4e1ec1b7450e713ef59ecb45e30a8c'
}

export const compareRecovery = (commit, first, second, env) => {
  assert(first.run && second.run, 'Expected two hosted Notes builds')
  assert(
    first.rollback && !Object.hasOwn(second, 'rollback'),
    'Expected recovery in the first slot only'
  )
  for (const report of [first, second])
    assert(!Object.hasOwn(report, 'performance'))
  const { rollback, ...sample } = first
  const steps = verifyNotesLaunches(rollback.launches)
  assert.deepEqual(
    rollback,
    {
      restore: restoreClient.executable,
      restoreBundle: restoreClient.bundle,
      steps,
      launches: rollback.launches
    },
    'Recovery does not match the trusted Notes client and suite'
  )
  // vx-bot/NOTE: Keep local-only archive rules intact. Compare the two independently issued unsigned build records.
  return compare('notes', commit, sample, second, env)
}

if (import.meta.main) {
  const [commit, ...files] = process.argv.slice(2)
  const ci = process.env.GITHUB_ACTIONS === 'true'
  if (ci) {
    assert.equal(files.length, 0)
    assert.equal(process.env.FIRST_STATUS, 'success')
    assert.equal(process.env.SECOND_STATUS, 'success')
  }
  const reports = ci
    ? [JSON.parse(process.env.FIRST), JSON.parse(process.env.SECOND)]
    : readPair(files)
  const digest = compareRecovery(
    commit,
    reports[0],
    reports[1],
    ci ? process.env : undefined
  )
  const { steps, launches } = reports[0].rollback
  const lines = [
    'Matching unsigned Notes builds at ' + commit,
    'Build SHA-256 ' + digest,
    'First build passed ' +
      steps +
      ' recovery steps across ' +
      launches.length +
      ' launches.',
    'Restore manifest SHA-256 ' + restoreClient.bundle,
    ...reports.map(
      (report, i) =>
        (i === 0 ? 'First' : 'Second') +
        ' JSON SHA-256 ' +
        hash(serializeReport(report))
    )
  ]
  const text = lines.join('\n\n') + '\n'
  console.log(text)
  if (ci) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
}
