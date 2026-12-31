import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const inspect = (bin, args, cwd, env) =>
  execFileSync(bin, args, {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 600000
  }).trim()

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

// vx-bot/NOTE: An executable built before its source commit can claim the previous revision.
// Verify Go's embedded metadata, even when two independent caches produced identical bytes.
export const verifyBuild = (info, revision) => {
  assert.match(revision, /^[0-9a-f]{40}$/)
  assert.equal(info.Path, 'vx.local/todo-api')
  assert.equal(info.Main.Path, info.Path)
  assert.equal(info.GoVersion, 'go1.25.14')
  const settings = Object.fromEntries(
    info.Settings.map(({ Key, Value }) => [Key, Value])
  )
  assert.equal(settings.vcs, 'git')
  assert.equal(
    settings['vcs.revision'],
    revision,
    'Unexpected service revision'
  )
  assert.equal(
    settings['vcs.modified'],
    'false',
    'Go reports uncommitted source'
  )
  assert.equal(settings['-trimpath'], 'true')
  assert.equal(settings.CGO_ENABLED, '1')
  assert.equal(settings.GOOS, process.platform)
  assert.equal(settings.GOARCH, process.arch === 'x64' ? 'amd64' : process.arch)
  assert(info.Deps.some(d => d.Path === 'github.com/mattn/go-sqlite3'))
  for (const dependency of info.Deps) {
    assert(!dependency.Replace)
    assert.match(dependency.Sum, /^h1:.+/)
  }
  return {
    revision,
    go: info.GoVersion,
    platform: settings.GOOS + '/' + settings.GOARCH,
    dependencies: info.Deps.map(({ Path, Version, Sum }) => ({
      path: Path,
      version: Version,
      sum: Sum
    }))
  }
}

export const buildService = (repo, revision, output) => {
  assert(isAbsolute(repo) && isAbsolute(output))
  assert.match(revision, /^[0-9a-f]{40}$/)
  const scratch = mkdtempSync(join(tmpdir(), 'vx-api-build-'))
  const copy = join(scratch, 'source')
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: scratch,
    ...(process.env.GOPATH ? { GOPATH: process.env.GOPATH } : {}),
    ...(process.env.GOMODCACHE ? { GOMODCACHE: process.env.GOMODCACHE } : {}),
    GOTOOLCHAIN: 'local',
    GOENV: 'off',
    GOWORK: 'off',
    GOPROXY: 'off',
    CGO_ENABLED: '1',
    GOMAXPROCS: '3',
    GOCACHE: join(scratch, 'cache')
  }
  try {
    const git = (...args) => inspect('git', args, scratch, env)
    assert.equal(git('-C', repo, 'rev-parse', '--show-toplevel'), repo)
    git(
      'clone',
      '-q',
      '--local',
      '--no-hardlinks',
      '--no-checkout',
      '--',
      repo,
      copy
    )
    git('-C', copy, 'checkout', '-q', '--detach', revision)
    const cwd = join(copy, 'apps/todo-api')
    const go = (...args) => inspect('go', args, cwd, env)
    assert.equal(git('-C', copy, 'rev-parse', 'HEAD'), revision)
    assert.equal(git('-C', copy, 'status', '--porcelain'), '')
    assert.equal(go('env', 'GOVERSION'), 'go1.25.14')
    go('mod', 'verify')
    go(
      'build',
      '-trimpath',
      '-mod=readonly',
      '-buildvcs=true',
      '-o',
      output,
      '.'
    )
    assert.equal(git('-C', copy, 'status', '--porcelain'), '')
    const crmSpec = join(cwd, 'crm.openapi.v1.json')
    return {
      ...verifyBuild(
        JSON.parse(go('version', '-m', '-json', output)),
        revision
      ),
      schema: sha256(readFileSync(join(cwd, 'openapi.v1.json'))),
      crmSchema: existsSync(crmSpec) ? sha256(readFileSync(crmSpec)) : null,
      executable: sha256(readFileSync(output))
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
