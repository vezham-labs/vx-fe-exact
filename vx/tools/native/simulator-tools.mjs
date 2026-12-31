import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

export const packageBundle = (kit, target) =>
  execFileSync('/usr/bin/ditto', [
    '-c',
    '-k',
    '--norsrc',
    '--keepParent',
    resolve(kit),
    resolve(target)
  ])
