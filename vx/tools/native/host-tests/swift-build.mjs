import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  globSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import { apps } from '../../native-kit/exact3-payload.mjs'
import { env } from '../../native-kit/exact3.mjs'

const here = import.meta.dirname
const exact = env.EXACT_ROOT
const providers = { todos: 'TodoStore', notes: 'Notebook' }

// vx-bot/NOTE: Use Exact's locked schema crate and Apple call generator without building the whole host.
const compiler = dir => {
  const target = join(dir, 'schema')
  execFileSync(
    'cargo',
    [
      'build',
      '--package',
      'exact-module-schema',
      '--lib',
      '--locked',
      '--offline',
      '--config',
      'profile.dev.package."*".opt-level=0',
      '--jobs',
      '2',
      '--target-dir',
      target
    ],
    {
      cwd: exact,
      env: { ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
      stdio: 'inherit'
    }
  )
  // vx-bot/NOTE: Search only this run's Cargo output. The pinned toolchain keeps dependencies in per-crate directories.
  const debug = join(target, 'debug')
  const schema = join(debug, 'libexact_module_schema.rlib')
  assert.equal(realpathSync(schema), schema)
  assert(lstatSync(schema).isFile())
  const deps = globSync(['deps', 'build/*/*/out'], { cwd: debug }).map(
    folder => {
      const path = join(debug, folder)
      assert.equal(realpathSync(path), path)
      assert(lstatSync(path).isDirectory())
      return '-Ldependency=' + path
    }
  )
  assert(deps.length, 'Missing compiler dependencies')
  symlinkSync(exact, join(dir, 'exact'))
  copyFileSync(join(here, 'bindings.rs'), join(dir, 'bindings.rs'))
  const tool = join(dir, 'bindings')
  execFileSync(
    'rustc',
    [
      '--edition=2024',
      '--extern',
      'exact_module_schema=' + schema,
      ...deps,
      join(dir, 'bindings.rs'),
      '-o',
      tool
    ],
    // vx-bot/NOTE: Use the same rust-toolchain.toml for Cargo and rustc on a new developer Mac.
    { cwd: exact, env, stdio: 'inherit' }
  )
  rmSync(target, { recursive: true })
  return tool
}

export const generate = (dir, select = providers) => {
  const tool = compiler(dir)
  return Object.entries(select).map(([product, name]) => {
    const { provider, operations } = apps[product]
    const root = join(dir, product)
    const text = execFileSync(tool, [root, provider], { encoding: 'utf8' })
    const methods = Array.from(
      text.matchAll(/^\s+case "([^"]+)":/gm),
      m => m[1]
    )
    assert.deepEqual(
      methods.sort(),
      operations,
      'Unexpected generated Swift operations'
    )
    const file = join(dir, name + 'Bindings.swift')
    writeFileSync(file, text, { flag: 'wx' })
    const source = join(
      root,
      'modules',
      provider.slice('local/'.length),
      'apple',
      name + '.swift'
    )
    return { name, files: [file, source] }
  })
}

export const runtime = (dir, sdk, triple) => {
  const cwd = join(dir, sdk)
  mkdirSync(cwd)
  const compile = (...args) =>
    execFileSync(
      'xcrun',
      [
        '--sdk',
        sdk,
        'swiftc',
        '-swift-version',
        '6',
        '-parse-as-library',
        '-target',
        triple,
        '-module-cache-path',
        join(cwd, 'cache'),
        '-I',
        '.',
        '-L',
        '.',
        ...args
      ],
      { cwd, stdio: 'inherit' }
    )
  const link = []
  for (const name of ['ExactModules', 'ExactAppModules']) {
    compile(
      '-emit-library',
      '-emit-module',
      '-module-name',
      name,
      join(exact, 'modules/apple-runtime', name + '.swift'),
      '-o',
      join(cwd, 'lib' + name + '.dylib')
    )
    link.push('-l' + name)
  }
  return (...args) => compile(...link, ...args)
}

export const simulator = (dir, modules) => {
  const swift = runtime(dir, 'iphonesimulator', 'arm64-apple-ios17.0-simulator')
  for (const { name, files } of modules) {
    const file = join(dir, 'lib' + name + '.dylib')
    swift('-emit-library', '-module-name', name, ...files, '-o', file)
    const arch = execFileSync('xcrun', ['lipo', '-archs', file], {
      encoding: 'utf8'
    })
    const build = execFileSync('xcrun', ['vtool', '-show-build', file], {
      encoding: 'utf8'
    })
    assert.equal(arch.trim(), 'arm64')
    assert.match(build, /^\s*platform\s+IOSSIMULATOR\s*$/m)
    assert.match(build, /^\s*minos\s+17\.0\s*$/m)
    console.log('PASS arm64 iOS Simulator 17.0 provider link', name)
  }
}
