import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import { workspace } from './inputs.mjs'
import { serve } from './site.mjs'

export const buildReact = react => {
  console.log('Building React with Nx', react.name)
  execFileSync(
    join(workspace, 'node_modules/.bin/nx'),
    ['run', react.name + ':build', '--output-style=static'],
    { cwd: workspace, stdio: 'inherit' }
  )
}

export const review = async (app, react) => {
  if (!react) {
    execFileSync('/usr/bin/open', ['-n', app])
    return
  }
  buildReact(react)
  const { server, url } = await serve(
    join(workspace, react.path, '.output/public')
  )
  try {
    const response = await fetch(url)
    assert(
      response.ok && (await response.text()).includes('<html'),
      'Missing React shell'
    )
    console.log('React in Ark', url)
    execFileSync('/usr/bin/open', ['-b', 'app.vezham.ark', url])
    execFileSync('/usr/bin/open', ['-n', app])
  } catch (error) {
    server.close()
    throw error
  }
  try {
    execFileSync(
      '/usr/bin/osascript',
      [join(import.meta.dirname, 'tile.applescript'), app, url],
      { timeout: 35000, stdio: 'pipe' }
    )
    console.log('Ark on the left, AppKit on the right.')
  } catch (error) {
    console.warn(
      'Automatic placement unavailable. Use Window → Move & Resize → Left in Ark and Right in the Mac app.',
      error.stderr?.toString().trim().slice(0, 260) ||
        error.code ||
        error.signal
    )
  }
  console.log(
    'Keep this Nx process running for React. Ctrl+C stops the local site.'
  )
}
