import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pins = JSON.parse(
  readFileSync(new URL('./exact3-android-libs.json', import.meta.url))
)
const bundled = 'sqlite-bundled-android-2.6.2.aar'
export const androidLibraries = [
  'sqlite-android-2.6.2.aar',
  bundled,
  'annotation-jvm-1.9.1.jar'
]
export const androidContributions = {
  ['android/' + bundled]: ['jni/arm64-v8a/libsqliteJni.so']
}
const path = name => {
  assert(
    process.env.VX_EXACT3_LIBS,
    'Set VX_EXACT3_LIBS to an external directory for pinned Android and test libraries'
  )
  assert(Object.hasOwn(pins, name))
  return resolve(process.env.VX_EXACT3_LIBS, name)
}
const verify = (bytes, name) => {
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    pins[name].sha256,
    'Unexpected library digest for ' + name
  )
  return bytes
}
export const library = name => verify(readFileSync(path(name)), name)
export const testJars = () =>
  Object.keys(pins)
    .filter(name => name.endsWith('.jar'))
    .map(name => {
      library(name)
      return path(name)
    })

const fetchBytes = url =>
  execFileSync(
    'curl',
    [
      '-q',
      '-fsSL',
      '--proto',
      '=https',
      '--max-redirs',
      '3',
      '--retry',
      '2',
      '--max-time',
      '150',
      url
    ],
    { maxBuffer: 100 * 1024 * 1024 }
  )

// vx-bot/NOTE: A mirror can change the route, never the accepted bytes. Leave a mismatched local cache untouched.
export const downloadLibrary = (name, fetch = fetchBytes) => {
  assert(Object.hasOwn(pins, name), 'Unknown Android dependency')
  const { group, artifact, version } = pins[name]
  const suffix = [group.replaceAll('.', '/'), artifact, version, name].join('/')
  const sources = group.startsWith('androidx.')
    ? ['https://dl.google.com/dl/android/maven2']
    : [
        'https://repo.maven.apache.org/maven2',
        'https://maven-central.storage-download.googleapis.com/maven2'
      ]
  const failures = []
  for (const base of sources) {
    try {
      return verify(fetch(base + '/' + suffix), name)
    } catch (error) {
      failures.push(error)
      console.warn(
        'Rejected download',
        name,
        base,
        error.actual ?? error.code ?? 'unavailable'
      )
    }
  }
  throw new AggregateError(failures, 'No verified download for ' + name)
}

// vx-bot/NOTE: Downloads only happen on the explicit prepare target. Staging and tests run offline.
if (import.meta.main) {
  assert(
    process.argv.length === 2 ||
      (process.argv.length === 3 &&
        ['--jvm', '--builder'].includes(process.argv[2]))
  )
  const names = new Set(androidLibraries)
  for (const [name, { group }] of Object.entries(pins)) {
    if (
      process.argv[2] === '--jvm' ||
      (process.argv[2] === '--builder' && group.startsWith('org.jetbrains'))
    )
      names.add(name)
  }
  for (const name of names) {
    const file = path(name)
    if (existsSync(file)) library(name)
    else {
      const bytes = downloadLibrary(name)
      mkdirSync(process.env.VX_EXACT3_LIBS, { recursive: true, mode: 0o700 })
      writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })
    }
    console.log('Verified', name)
  }
}
