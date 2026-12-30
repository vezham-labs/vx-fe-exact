import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { mobileStep } from '../../../apps-internals/native-go/tools/exact3/android-link.mjs'
import {
  exact,
  packetFor,
  registered,
  sha,
  target,
  updates
} from '../../../apps-internals/native-go/tools/exact3/android-probe.mjs'
import { iosTarget } from '../../../apps-internals/native-go/tools/exact3/ios-probe.mjs'
import {
  compileMobile,
  overlayTools
} from '../../../apps-internals/native-go/tools/exact3/mobile.mjs'
import { invoke } from '../../../vx/tools/native/exact3.mjs'
import { stageLab } from './stage.mjs'

assert.equal(process.argv[2], '--interactions')
assert.equal(registered, 'crm')
const output = resolve(process.env.VX_INTERACTION_DIR)
const base = mkdtempSync(join(tmpdir(), 'vx-crm-'))
try {
  overlayTools(base)
  for (const host of ['ios', 'android']) {
    const platform = host === 'ios' ? iosTarget : target
    const packets = updates.map((edit, i) => {
      const { files, project } = mobileStep(host, edit)
      const { dir, plan, ibc, sites } = compileMobile(
        base,
        host + '-' + edit,
        host,
        files
      )
      if (edit === 'registered') {
        const { result } = invoke(dir, 'check', 'check', host, '--strict')
        assert(result.ok && result.errors === 0 && !result.holes.length)
      }
      const packet = {
        version: 3,
        engine: exact,
        target: platform,
        project,
        plan: readFileSync(plan, 'base64'),
        ibc: readFileSync(ibc, 'base64')
      }
      if (sites) packet.sites = readFileSync(sites, 'base64')

      packetFor(
        packet,
        {
          state: 'ready',
          generation: i,
          session: '00000000-0000-0000-0000-000000000000'
        },
        platform
      )
      return packet
    })
    const file = JSON.stringify({ project: registered, packets })
    writeFileSync(join(output, platform + '.json'), file, {
      flag: 'wx',
      mode: 0o600
    })
    console.log(platform, sha(file))
  }
  stageLab(output, process.env.VX_DUO_HELPER)
} finally {
  rmSync(base, { recursive: true, force: true })
}
