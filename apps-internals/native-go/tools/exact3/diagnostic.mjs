// vx-bot/NOTE: Only these static messages may be copied into a support report.
// Never interpolate an exception, file name, preview body, address or pairing code.
const advice = new Map([
  ['source', 'Check the manifest and shared files, then save or type retry.'],
  [
    'compile',
    'Run the project’s check-native target, then save or type retry.'
  ],
  ['reload', 'Check the host version and retry the last local change.'],
  ['handoff', 'Check the simulator kit and start a fresh pairing session.']
])

export const diagnostic = phase => {
  const stage = advice.has(phase) ? phase : 'unknown'
  return (
    '[native-go/' +
    stage +
    '] ' +
    (advice.get(stage) ?? 'Run native-go:doctor and retry.')
  )
}
