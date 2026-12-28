import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { edit } from './source.mjs'

export const iosId = 'app.vezham.native.go.exact3'
export const observerId = 'app.vezham.lab.nativegoobserve'
const asset = name => readFileSync(join(import.meta.dirname, name), 'utf8')
const guard = source =>
  '\n    #if RESIDENT && targetEnvironment(simulator)\n    ' +
  source +
  '\n    #endif'

// vx-bot/NOTE: Require every insertion site before writing anything. Run only on
// a private staging copy or the disposable GitHub checkout before compiling Exact.
export const iosEdits = apple => {
  const read = path => readFileSync(join(apple, path), 'utf8')
  const app = 'swift/App.swift',
    plan = 'swift/Applier.swift',
    carrier = 'swift/IbexCarrier.swift'
  const builder = 'tool/src/build/prebuilt.rs'
  const delegate =
    'final class SceneDelegate: UIResponder, UIWindowSceneDelegate {'
  const singleton = '    ensureSharedExactApp(self, &exactApp)'
  let code = edit(
    read(app),
    delegate,
    delegate + guard('private var vxReader: VxIosPreview?')
  )
  code = edit(
    code,
    singleton,
    guard(
      'if ProcessInfo.processInfo.environment["VX_GO_LAUNCH_KEY"] != nil { return nil }'
    ) + '\n    return ensureSharedExactApp(self, &exactApp)'
  )
  const launch = '    window.makeKeyAndVisible()'
  const close = '  func sceneDidDisconnect(_ scene: UIScene) {'
  code = edit(code, launch, launch + guard('vxReader = VxIosPreview(window)'))
  code = edit(code, close, close + guard('vxReader?.close(); vxReader = nil'))
  const load = 'func loadBundledPlan() throws -> Data {'
  const bytecode =
    '  public static func loadBundled(plan: Data) -> IbexCarrierHost? {'
  const stamp =
    '    let identifier = format!("org.exact.skeleton.{}.development.{session}", manifest.id);'
  return {
    [app]: code + '\n' + asset('IosPreview.swift'),
    [plan]: edit(
      read(plan),
      load,
      load + guard('if let pair = VxAssets.shared.read() { return pair.plan }')
    ),
    [carrier]: edit(
      read(carrier),
      bytecode,
      bytecode +
        guard(
          'if let pair = VxAssets.shared.read() { return pair.plan == plan ? IbexCarrierHost(plan: plan, ibc: pair.ibc) : nil }'
        )
    ),
    [builder]: edit(
      read(builder),
      stamp,
      [
        '    let identifier = if session == "vx-go" && manifest.id == "' +
          iosId +
          '" {',
        '        manifest.id.clone()',
        '    } else {',
        '        format!("org.exact.skeleton.{}.development.{session}", manifest.id)',
        '    };'
      ].join('\n')
    ),
    'tool/src/bin/vx-ios.rs': asset('vx-ios.rs')
  }
}

export const patchApple = apple => {
  const edits = iosEdits(apple)
  mkdirSync(join(apple, 'tool/src/bin'))
  for (const [path, data] of Object.entries(edits))
    writeFileSync(join(apple, path), data, {
      flag: path.endsWith('vx-ios.rs') ? 'wx' : 'w'
    })
}

export const observerProject = (source, destination) => {
  const folder = 'Observe.xcodeproj'
  const pbx = join(folder, 'project.pbxproj')
  const scheme = join(folder, 'xcshareddata/xcschemes/Observe.xcscheme')
  const copy = path => readFileSync(join(source, path), 'utf8')
  const settings = edit(copy(pbx), 'app.vezham.lab.foldobserve', observerId)
  const methods = copy('Observe.swift')
  const cut = methods.indexOf('  @MainActor private func showDraft(')
  assert(cut > 0)
  const checks =
    'import CryptoKit\n' +
    methods.slice(0, cut) +
    asset('IosChecks.swift.template') +
    '\n}\n'
  mkdirSync(join(destination, folder, 'xcshareddata/xcschemes'), {
    recursive: true
  })
  for (const [file, data] of [
    [pbx, settings],
    [scheme, copy(scheme)],
    ['Observe.swift', checks]
  ])
    writeFileSync(join(destination, file), data, { flag: 'wx' })
}
