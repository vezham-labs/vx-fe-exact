import { constants, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { edit } from './source.mjs'

// vx-bot/NOTE: Kotlin installs a library only for apps with compiled app code.
// If the Rust loader waits for one on a TS-only host, the initial readNotes
// call stays queued forever. Keep dynamic plan loading for all preview edits.
export const matchAndroidLibraries = script =>
  edit(
    script,
    'if [ "$has_app_code" = 1 ] || [ "$dev_host" = 1 ]; then\n    host_app_code=1',
    'if [ "$has_app_code" = 1 ]; then\n    host_app_code=1'
  )

// vx-bot/NOTE: Patch only the isolated Android host in a disposable checkout.
// Keep upstream's dynamic development engine, manifest and APK verification.
export const patchAndroid = root => {
  const host = join(root, 'app/src/main/java/exact/android')
  const patch = (name, ...edits) => {
    const path = join(host, name)
    let out = readFileSync(path, 'utf8')
    for (const pair of edits) out = edit(out, ...pair)
    writeFileSync(path, out)
  }
  copyFileSync(
    join(import.meta.dirname, 'VxPreview.kt'),
    join(host, 'VxPreview.kt'),
    constants.COPYFILE_EXCL
  )
  const builder = join(root, 'build.sh')
  writeFileSync(builder, matchAndroidLibraries(readFileSync(builder, 'utf8')))
  patch('DeliveryStub.kt', [
    'open(assets.open("app.plan")',
    'open(vxRelease.plan ?: assets.open("app.plan")',
    2
  ])
  patch('ibex/ExactIbexBoot.kt', [
    'val ibcBytes = context.releaseFiles()',
    'val ibcBytes = (context as ExactActivity).vxRelease.ibc ?: context.releaseFiles()'
  ])
  patch(
    'ExactActivity.kt',
    [
      '    private val presentations =',
      '    internal val vxRelease = VxPreview.current\n    private val presentations ='
    ],
    [
      '        super.onCreate(savedInstanceState)',
      '        VxPreview.checkHost(this)\n        super.onCreate(savedInstanceState)'
    ],
    [
      '        super.dump(prefix, fd, writer, args)',
      '        if (VxPreview.inspect(this, writer, args, splashExit.backgroundCleared && sessionHandle != 0L)) return\n        super.dump(prefix, fd, writer, args)'
    ],
    [
      '        super.onSaveInstanceState(outState)',
      '        super.onSaveInstanceState(outState)\n        if (vxRelease !== VxPreview.current) { outState.clear(); return }'
    ],
    // vx-bot/NOTE: The default application caches its first plan. Instead each activity owns
    // one native app and retires it after closing its session on the owner queue.
    [
      `                val sharedApp = when {
                    EXACT_OPEN_URL -> urlApp(plan, appHost?.sharedAppHandle(plan))
                    appHost != null -> appHost.sharedAppHandle(plan)
                    OWNS_APP -> Native.appCreate(plan)
                    else -> 0L
                }`,
      `                val sharedApp = if (ROOT_SETTINGS) {
                    createApp(plan, getSharedPreferences("exact.state", android.content.Context.MODE_PRIVATE))
                } else Native.appCreate(plan)
                check(sharedApp != 0L)`
    ],
    [
      'if (OWNS_APP && application !is ExactAppHost) {',
      'if (appHandle != 0L) {'
    ]
  )
}
