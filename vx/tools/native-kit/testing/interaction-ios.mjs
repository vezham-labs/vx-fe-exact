import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { digest } from './ios-artifact.mjs'
import { checkDuoImage, duoDisplay } from './ios-probe.mjs'

export const iosInteraction =
  (project, marker, steps) =>
  async ({ root, profile, pin, folder, hinge, sim, assertOwned, status }) => {
    assert.equal(status.project, project)
    assert.equal(status.generation, 1)
    assert.equal(!!hinge, profile.family === 'duo')
    const products = resolve(project + '-derived/Build/Products')
    const specs = readdirSync(products).filter(x =>
      /^Observe_iphonesimulator[\d.]+-arm64\.xctestrun$/.test(x)
    )
    assert.equal(specs.length, 1)
    const spec = join(products, specs[0])
    const checks = []
    try {
      for (const [method, phase, angle] of steps) {
        assertOwned()
        if (hinge) assert.equal(await hinge.fold(angle), angle)
        const path = join(root, phase + '.xcresult')
        const log = join(root, phase + '.log')
        console.log(
          'Starting',
          project,
          phase,
          profile.family,
          hinge ? angle : ''
        )
        let output
        try {
          output = execFileSync(
            '/usr/bin/xcodebuild',
            [
              'test-without-building',
              '-xctestrun',
              spec,
              '-destination',
              'id=' + pin,
              '-parallel-testing-enabled',
              'NO',
              '-only-testing:Observe/Observe/' + method,
              '-derivedDataPath',
              join(root, 'case-work'),
              '-resultBundlePath',
              path
            ],
            {
              timeout: 180000,
              encoding: 'utf8',
              maxBuffer: 16 * 1024 * 1024,
              stdio: 'pipe'
            }
          )
        } catch (e) {
          writeFileSync(log, [e.stdout, e.stderr].join('\n'))
          throw Error('Inspect ' + log + ' and ' + path)
        }
        writeFileSync(log, output)
        const result = JSON.parse(
          execFileSync(
            '/usr/bin/xcrun',
            [
              'xcresulttool',
              'get',
              'test-results',
              'summary',
              '--compact',
              '--path',
              path
            ],
            { encoding: 'utf8' }
          )
        )
        assert(
          result.result === 'Passed' &&
            result.passedTests === 1 &&
            !result.skippedTests &&
            !result.failedTests
        )
        const markers = output.split('\n').filter(l => l.startsWith(marker))
        assert.equal(markers.length, 1)
        const row = JSON.parse(markers[0].slice(marker.length))
        assert.equal(row.phase, phase)
        assertOwned()
        const file = join(root, phase + '.png')
        if (hinge) {
          row.angle = await hinge.readAngle()
          assert.equal(row.angle, angle)
          const geo = JSON.parse(
            readFileSync(join(folder, 'vx-layout.json'), 'utf8')
          )
          assert.equal(geo.pid, status.pid)
          assert.equal(geo.generation, status.generation)
          assert.equal(row.width, geo.width)
          assert.equal(row.height, geo.height)
          assert.equal(geo.contentLeft, geo.safeLeft)
          assert.equal(geo.contentRight, geo.safeRight)
          assert.equal(geo.viewport, row.width - geo.safeLeft - geo.safeRight)
          assert.equal(row.split, angle !== 0)
          assert(row.left >= geo.safeLeft && row.right >= geo.safeRight)
          row.geometry = geo
          sim('io', pin, 'screenshot', '--display=' + duoDisplay(row), file)
          checkDuoImage(row, readFileSync(file))
        } else {
          assert.equal(row.split, profile.family === 'ipad')
          sim('io', pin, 'screenshot', file)
        }
        row.capture = digest(file)
        checks.push(row)
        console.log('PASS', project, phase, row.width, row.height, row.split)
      }
      if (hinge) assert.deepEqual(checks[0].geometry, checks.at(-1).geometry)
      return checks
    } finally {
      if (hinge && (await hinge.readAngle()) !== 0) await hinge.fold(0)
    }
  }
