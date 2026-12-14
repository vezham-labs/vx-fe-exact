import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

import { home } from './previews.mjs'

const app = join(home, 'dist/macos/NativeGo.app')
execFileSync('codesign', ['--verify', '--deep', '--strict', app])
execFileSync('open', [app])
