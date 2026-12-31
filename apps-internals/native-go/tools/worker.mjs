// vx-bot/NOTE: Signing, session and TLS credentials belong to their owners, never a preview compiler.
export const toolEnvironment = (source = process.env) =>
  Object.fromEntries(
    [
      'HOME',
      'PATH',
      'TMPDIR',
      'USER',
      'LOGNAME',
      'XDG_CACHE_HOME',
      'LANG',
      'LC_ALL',
      'SHELL',
      'RUSTUP_HOME',
      'CARGO_HOME',
      'DEVELOPER_DIR',
      'SDKROOT',
      'BUN_INSTALL',
      'MACOSX_DEPLOYMENT_TARGET'
    ]
      .filter(k => source[k] !== undefined)
      .map(k => [k, source[k]])
  )
