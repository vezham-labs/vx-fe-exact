import assert from 'node:assert/strict'
import {
  constants,
  copyFileSync,
  mkdtempSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

import { digest } from '../../../vx/tools/native-kit/exact3-payload.mjs'
import { notesClient } from './mac-client.mjs'
import { rehearseNotes } from './mobile-session.mjs'

const app = process.env.VX_NOTES_LAB_APP
assert(
  app && isAbsolute(app),
  'Select the Exact 3 development app with VX_NOTES_LAB_APP'
)
const binary = join(app, 'Contents/MacOS/VezhamNotes')
const hash = digest(binary)
const launches = []
const launch = notesClient(app, false, launches)
const home = realpathSync(mkdtempSync(join(tmpdir(), 'vx-notes-lab-mac-')))
try {
  const result = await rehearseNotes(
    home,
    ({ source, output, name, title, body }) => {
      const store = { home, file: output }
      copyFileSync(source, output, constants.COPYFILE_EXCL)
      if (name === 'opened') launch(store, name, [], [title, 'Original'])
      else if (name === 'edited')
        launch(
          store,
          name,
          [
            'press:edit-1',
            'wait-for:body:12000',
            'type:body:' + body,
            'press:save',
            'wait-for:body-1:12000'
          ],
          [title, body]
        )
      else if (name === 'trashed')
        launch(
          store,
          name,
          [
            'press:pinned',
            'wait-for:edit-1:12000',
            'press:trash-1',
            'wait-for:empty:12000'
          ],
          ['0 notes']
        )
      else if (name === 'restored')
        launch(
          store,
          name,
          [
            'press:trash',
            'wait-for:restore-1:12000',
            'press:restore-1',
            'wait-for:empty:12000',
            'press:pinned',
            'wait-for:edit-1:12000'
          ],
          [title, body, 'Unpin']
        )
      else {
        assert.equal(name, 'refused')
        const report = launch(
          store,
          name,
          [],
          ['Cannot open local notes. Check storage and the app version.'],
          true
        )
        assert(!report.texts.includes(title))
      }
    }
  )
  assert.equal(digest(binary), hash)
  assert.deepEqual(
    launches.map(item => item.label),
    ['opened', 'edited', 'trashed', 'restored', 'refused']
  )
  console.log(JSON.stringify({ host: 'AppKit', hash, launches, ...result }))
} finally {
  rmSync(home, { recursive: true, force: true })
}
