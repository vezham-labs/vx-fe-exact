import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  symlinkSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

// vx-bot/NOTE: A Git hook can set an absolute index path. Keep the clone's index inside the clone.
const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))
)
const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    env: gitEnv,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  })
const sources = (root, ...paths) =>
  git(
    root,
    'ls-files',
    '-coz',
    '--exclude-standard',
    '--deduplicate',
    '--',
    ...paths
  )
    .split('\0')
    .filter(Boolean)

const hasCheckout = root =>
  existsSync(join(root, '.git')) &&
  sources(root, 'apps*/**/exact.mjs').some(file =>
    lstatSync(join(root, dirname(file), '.exact', 'checkout'), {
      throwIfNoEntry: false
    })?.isSymbolicLink()
  )

const populate = (root, dir) => {
  // vx-bot/NOTE: Preserve Git history for churn, including when HEAD has local commits.
  git(
    root,
    'clone',
    '--quiet',
    '--local',
    '--shared',
    '--no-checkout',
    '--no-tags',
    '--',
    root,
    dir
  )
  git(dir, 'read-tree', 'HEAD')
  // vx-bot/NOTE: Directory-only gitignore patterns do not match the dependency links.
  appendFileSync(join(dir, '.git/info/exclude'), '\nnode_modules\n')
  const packages = []
  for (const file of sources(root)) {
    const src = join(root, file)
    const dest = join(dir, file)
    const stat = lstatSync(src, { throwIfNoEntry: false })
    if (!stat) continue
    mkdirSync(dirname(dest), { recursive: true })
    if (stat.isSymbolicLink()) symlinkSync(readlinkSync(src), dest)
    else if (stat.isFile()) copyFileSync(src, dest)
    if (basename(file) === 'package.json') packages.push(dirname(file))
  }
  for (const base of packages) {
    const modules = join(root, base, 'node_modules')
    const dest = join(dir, base, 'node_modules')
    if (existsSync(modules) && !existsSync(dest))
      symlinkSync(modules, dest, 'junction')
  }
}

// vx-bot/NOTE: Fallow expands the nested pnpm workspace glob before applying ignorePatterns.
// An Exact checkout under an app points at another repository with its own build trees.
export const withFallowRoot = (root, run) => {
  if (!hasCheckout(root)) return run(root)
  const dir = mkdtempSync(join(tmpdir(), 'vx-fallow-'))
  try {
    populate(root, dir)
    return run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
