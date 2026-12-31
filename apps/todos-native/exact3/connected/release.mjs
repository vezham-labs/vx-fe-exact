import assert from 'node:assert/strict'
import { join } from 'node:path'

import { digest } from '../../../../vx/tools/native-kit/exact3-payload.mjs'
import { verifyTodoLaunches } from '../../../../vx/tools/native-kit/exact3-probes.mjs'
import { withRecoveryCopy } from '../../../../vx/tools/native-kit/exact3-recovery.mjs'
import { cli, env, invoke } from '../../../../vx/tools/native-kit/exact3.mjs'
import { connected } from './run.mjs'

export const recoverTodosRelease = (folder, proof) =>
  withRecoveryCopy(folder, proof, 'todos', async copy => {
    const fixtures = () => ({
      api: digest(process.env.TODO_API_BIN),
      restore: digest(
        join(process.env.TODO_RESTORE_MAC, 'Contents/MacOS/Connected Todos')
      )
    })
    const baseline = fixtures()
    const launches = await connected({
      target: 'connected-release',
      releaseRoot: join(folder, 'rehearsal'),
      cli,
      env,
      invoke,
      releaseApp: copy
    })
    assert.deepEqual(fixtures(), baseline)
    const steps = verifyTodoLaunches(launches)
    return { ...baseline, suite: 'integrity', steps, launches }
  })

export const measureTodosRelease = (folder, proof) =>
  withRecoveryCopy(folder, proof, 'todos', copy =>
    connected({
      target: 'connected-measure-release',
      releaseRoot: join(folder, 'measurement'),
      cli,
      env,
      invoke,
      releaseApp: copy
    })
  )
