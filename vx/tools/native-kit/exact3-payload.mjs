import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const iosNames = Object.freeze({
  todos: 'Connected Todos',
  notes: 'Vezham Notes',
  crm: 'Vezham CRM'
})

export const apps = {
  todos: {
    id: 'app.vezham.todos.exact3.connected',
    executable: 'ConnectedTodos',
    provider: 'local/todo-store',
    operations: [
      'commit',
      'enter',
      'exchange',
      'leave',
      'lookup',
      'profile',
      'stamp'
    ]
  },
  notes: {
    id: 'app.vezham.notes.exact3',
    executable: 'VezhamNotes',
    provider: 'local/notebook',
    operations: ['readBook', 'writeBook']
  }
}
export const releaseApps = Object.freeze({
  ...apps,
  crm: { id: 'app.vezham.crm', executable: 'VezhamCRM', operations: [] }
})
export const hash = value => createHash('sha256').update(value).digest('hex')
export const digest = file => hash(readFileSync(file))
export const manifest = dir => {
  const rows = []
  const walk = (path, prefix) => {
    const stat = lstatSync(path)
    assert(!stat.isSymbolicLink(), 'Unexpected symbolic link: ' + prefix)
    if (stat.isDirectory()) {
      for (const name of readdirSync(path).sort()) {
        walk(join(path, name), prefix ? prefix + '/' + name : name)
      }
    } else {
      assert(stat.isFile(), 'Unexpected file type: ' + prefix)
      rows.push({
        file: prefix,
        mode: stat.mode & 0o777,
        size: stat.size,
        sha256: digest(path)
      })
    }
  }
  walk(dir, '')
  assert(rows.length, 'Empty tree')
  return rows
}

// vx-bot/NOTE: Exact --unsigned on Apple silicon retains the linker's ad hoc signature. A signed app bundle is a different build.
export const verifyLinkerStamp = details => {
  assert.match(details, /^Signature=adhoc$/m)
  assert.match(
    details,
    /^CodeDirectory .* flags=0x20002\(adhoc,linker-signed\) /m
  )
  assert.match(details, /^TeamIdentifier=not set$/m)
  assert.doesNotMatch(details, /^Authority=/m)
}

export const verifyNativeModules = (product, host, metadata) => {
  if (product === 'crm') {
    if (metadata !== undefined) {
      assert.deepEqual(metadata.grants, [])
      assert.equal(metadata.target, host)
      assert.equal(metadata.surface.artifact_id, releaseApps.crm.id)
      assert.deepEqual(metadata.surface.entries, [])
      assert.deepEqual(metadata.implementations, {})
    }
    return metadata
  }
  assert.deepEqual(metadata.grants, [])
  verifySurface(product, host, metadata)
  return metadata
}

// vx-bot/NOTE: Only standalone sign-in hosts may carry the callback grant. Keep the lab and preview checks grant-free.
export const verifyAppleAccountModules = (host, metadata) => {
  assert(['macos', 'ios'].includes(host))
  assert.deepEqual(metadata.grants, [
    { kind: 'capability', name: 'auth.redirect' }
  ])
  verifySurface('todos', host, metadata)
}

const verifySurface = (product, host, metadata) => {
  assert(Object.hasOwn(apps, product))
  assert(['macos', 'ios', 'android'].includes(host))
  const { id, provider, operations } = apps[product]
  const { surface, implementations, target } = metadata
  assert.equal(target, host)
  assert.equal(surface.artifact_id, id)
  assert.equal(surface.artifact_kind, 'main-executable')
  assert.deepEqual(Object.keys(implementations), [provider])
  assert.match(implementations[provider], /^[0-9a-f]{64}$/)
  assert.deepEqual(
    surface.entries
      .map(entry => {
        assert.equal(entry.package_id, provider)
        assert.equal(entry.symbol_kind, 'operation')
        assert.equal(entry.provider, 'default')
        assert.equal(entry.slice, 'core')
        assert.match(entry.target_schema_digest, /^[0-9a-f]{64}$/)
        return entry.symbol_name
      })
      .sort(),
    operations
  )
}

export const verifyBuild = (product, output, report) => {
  assert(Object.hasOwn(releaseApps, product))
  const { result } = report
  assert.equal(report.verb, 'build')
  assert.equal(report.verdict, 'pass')
  assert.equal(report.exit_code, 0)
  assert.deepEqual(report.findings, [])
  assert.equal(result.target, 'macos')
  assert.equal(result.profile, 'direct')
  assert.equal(result.flavor, 'release')
  assert.equal(result.release, true)
  assert.equal(result.signed, false)
  assert.equal(result.distributable, false)
  assert.equal(result.notarized, false)
  assert.equal(result.build_mode, 'local-xcode')
  assert.match(result.plan_digest, /^[a-f0-9]{64}$/)
  const { executable } = releaseApps[product]
  const bundle = join(output, executable + '.app')
  assert.equal(result.bundle, bundle)
  assert.equal(
    result.dsym_archive,
    join(
      output,
      executable + '-' + result.plan_digest.slice(0, 12) + '.dSYM.zip'
    )
  )
  assert(
    lstatSync(result.dsym_archive).isFile() &&
      lstatSync(result.dsym_archive).size > 0
  )
  const files = manifest(bundle)
  const requireFile = name => {
    const file = files.find(entry => entry.file === 'Contents/' + name)
    assert(file?.size, 'Missing or empty ' + name)
    return file
  }
  assert(
    !files.some(
      ({ file }) =>
        file.includes('_CodeSignature/') ||
        file.endsWith('.provisionprofile') ||
        file.endsWith('.mobileprovision')
    ),
    'Unexpected signing material'
  )
  requireFile('Info.plist')
  requireFile('Resources/app.ibc')
  const metadata =
    product === 'crm'
      ? files.find(row => row.file === 'Contents/Resources/ExactModules.json')
      : requireFile('Resources/ExactModules.json')
  verifyNativeModules(
    product,
    'macos',
    metadata && JSON.parse(readFileSync(join(bundle, metadata.file), 'utf8'))
  )
  assert.equal(requireFile('Resources/plan.bin').sha256, result.plan_digest)
  assert(
    requireFile('MacOS/' + executable).mode & 0o100,
    'Missing executable bit'
  )
  return files
}

// vx-bot/NOTE: Every app file participates, including the Mach-O executable. The report records the external debug archive digest separately.
export const proofDigest = ({
  product,
  commit,
  toolchain,
  inputs,
  payload
}) => {
  assert(Object.hasOwn(releaseApps, product))
  assert.match(commit, /^[0-9a-f]{40}$/)
  assert(inputs.length && payload.length)
  const tools = Object.entries(toolchain).sort(([a], [b]) => a.localeCompare(b))
  assert(
    tools.length &&
      tools.every(([, value]) => typeof value === 'string' && value.trim())
  )
  return hash(JSON.stringify([1, product, commit, tools, inputs, payload]))
}
