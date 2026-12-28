import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { withMacControl } from '../../../../vx/tools/native/exact3-control.mjs'
import { prepare } from './build.mjs'
import { sources } from './source.mjs'
import { digest, paired, present } from './transport.mjs'

export const withPreview = async (
  run,
  { foreground = false, project = 'todos' } = {}
) => {
  const compile = prepare()
  const folder = mkdtempSync('/private/tmp/vx-go-')
  let sequence = 0
  try {
    const build = files => {
      const dir = join(folder, 'app-' + ++sequence)
      try {
        const started = performance.now()
        const product = compile(dir, files)
        console.log(
          'Mac host',
          product.action,
          '·',
          Math.round(performance.now() - started),
          'ms'
        )
        return product
      } finally {
        if (sequence > 1) rmSync(dir, { recursive: true, force: true })
      }
    }
    const initial = sources(project)
    const first = build(initial)
    const executable = digest(readFileSync(first.binary))
    return await withMacControl(
      folder,
      first.binary,
      {},
      async api => {
        const { send } = api
        const status = () => send('vx-status')
        const identity = await status()
        assert.equal(identity.generation, 0)
        assert(identity.pid > 0 && identity.host)
        const check = async generation => {
          assert.deepEqual(await status(), { ...identity, generation })
        }
        let generation = 0
        const publish = async (name, compiled) => {
          assert.equal(compiled.template, first.template)
          const packet = {
            ...compiled.data,
            project: name,
            generation: generation + 1
          }
          const reply = await paired(name, packet, data =>
            present(folder, send, data)
          )
          assert.equal(reply.pid, identity.pid)
          assert.equal(reply.host, identity.host)
          generation++
          await check(generation)
          return packet
        }
        const reject = async (packet, name, hash) => {
          await assert.rejects(
            present(folder, send, packet, name, hash),
            /Incompatible preview/
          )
          await check(generation)
        }
        const result = await run({
          ...api,
          initial,
          first,
          build,
          publish,
          reject
        })
        if (!foreground) await check(generation)
        assert.equal(digest(readFileSync(first.binary)), executable)
        return { executable, template: first.template, generation, ...result }
      },
      { foreground }
    )
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
