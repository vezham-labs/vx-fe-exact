import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { edit } from './source.mjs'

// vx-bot/NOTE: Only the private git archive is edited. Keep admission, signing and all
// platform tool invocations in the pinned upstream builder.
export const overlay = root => {
  const host = join(root, 'host/macos')
  const read = name => readFileSync(join(host, name), 'utf8')
  const write = (name, data) => writeFileSync(join(host, name), data)
  const asset = name => readFileSync(join(import.meta.dirname, name), 'utf8')
  const control = 'swift/ControlServer.swift'
  const session = 'swift/SessionView.swift'
  const select = 'src/select.rs'
  const props = [
    '  private var previewGeneration = 0',
    '  private let previewID = UUID().uuidString',
    '  private weak var previewWindow: ExactWindow?',
    '  private var previewStarted = false',
    '  private weak var host: SessionView?'
  ].join('\n')
  let code = edit(read(control), '  private weak var host: SessionView?', props)
  code = edit(
    code,
    '    switch op {',
    [
      '    switch op {',
      '    case "vx-status": return previewStatus(host)',
      '    case "vx-preview": return preview(host, cmd)'
    ].join('\n')
  )
  const loadSites =
    'func loadMacSites(_ view: SessionView, _ session: UnsafeMutableRawPointer) -> Bool {'
  code = edit(
    code,
    loadSites,
    loadSites +
      '\n  if let data = view.vxSites { return installMacSites(session, data) }'
  )
  write(control, code + '\n' + asset('Preview.swift'))
  let view = edit(
    read(session),
    'if startControl { startMacControlServerIfRequested(self) }',
    'if startControl && controlServerStorage == nil { startMacControlServerIfRequested(self) }'
  )
  view = edit(
    view,
    '  func presentRefusal(_ message: String) {',
    [
      '  var vxSites: Data?',
      '  var preparingPreview = false, previewRefused = false',
      '  func presentRefusal(_ message: String) {',
      '    if preparingPreview { previewRefused = true; return }'
    ].join('\n')
  )
  write(session, view)
  // vx-bot/NOTE: Both projects use plain editable fields. Compile the editor support into the template.
  write(
    select,
    edit(read(select), 'prepare_editor: false,', 'prepare_editor: true,')
  )
  mkdirSync(join(host, 'src/bin'), { recursive: true })
  write('src/bin/vx-preview.rs', asset('vx-preview.rs'))
}
