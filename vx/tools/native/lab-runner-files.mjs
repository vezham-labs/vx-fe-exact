import { copyFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const lab = 'apps-internals/native-go/tools/lab'
const root = resolve(import.meta.dirname, '../../..')

export const copyLabRunner = (dir, modules) => {
  for (const folder of ['vx/tools/native', lab])
    mkdirSync(join(dir, folder), { recursive: true })
  for (const name of ['connected-driver', ...modules])
    copyFileSync(
      join(import.meta.dirname, name + '.mjs'),
      join(dir, 'vx/tools/native', name + '.mjs')
    )
  for (const name of ['apple', 'jobs', 'link', 'ticket', 'probe', 'duo'])
    copyFileSync(join(root, lab, name + '.mjs'), join(dir, lab, name + '.mjs'))
}
