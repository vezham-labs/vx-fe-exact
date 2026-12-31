import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  checkControls,
  stageNativeUI
} from '../../../../../vx/tools/native-kit/exact3-stage.mjs'
import { cli, env, invoke } from '../../../../../vx/tools/native-kit/exact3.mjs'

const source = import.meta.dirname
const stage = (dir, target) => {
  for (const name of ['app.json', 'app.contract'])
    copyFileSync(join(source, name), join(dir, name))
  stageNativeUI(dir, target)
  const check = invoke(dir, target, 'check', target, '--strict').result
  assert.equal(check.ok, true)
  assert.deepEqual(check.holes, [])
  checkControls(source, dir, target, invoke)
}

const testBrowser = dir => {
  // vx-bot/NOTE: The browser runner rejects root-font-size. Chromium exercises the same size below.
  const all = readFileSync(join(dir, 'controls.test.contract'), 'utf8')
  const suite = all.replace('  prefer root-font-size "24px"\n', '')
  assert.notEqual(suite, all)
  const file = 'browser.test.contract'
  writeFileSync(join(dir, file), suite)
  const { result } = invoke(dir, 'browser', 'test', 'web', file)
  const names = Array.from(
    suite.matchAll(/^test "([^"]+)"/gm),
    match => match[1]
  )
  assert.deepEqual(
    result.tests.map(row => row.name),
    names
  )
  for (const row of result.tests) {
    assert(
      row.checkpoint && row.inputs.some(input => input.startsWith('press '))
    )
    assert.deepEqual(row.failures, [])
    console.log('PASS Chromium Contract', row.name)
  }
}

const contrast = async node => {
  const ratio = await node.evaluate(element => {
    const luminance = value => {
      const rgb = value
        .match(/[0-9.]+/g)
        .slice(0, 3)
        .map(v => Number(v) / 255)
        .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
    }
    let box = element
    while (box && getComputedStyle(box).backgroundColor === 'rgba(0, 0, 0, 0)')
      box = box.parentElement
    if (!box) throw Error('Missing opaque background')
    const fg = luminance(getComputedStyle(element).color)
    const bg = luminance(getComputedStyle(box).backgroundColor)
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
  })
  assert(
    ratio >= 4.5,
    'Insufficient contrast ' + ratio + ' on ' + (await node.textContent())
  )
}

// vx-bot/NOTE: Check the actual accessibility tree in each state. Keep axe in the test process.
const scan = async (page, name) => {
  const result = await page.evaluate(async () => {
    const report = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
      }
    })
    return {
      passes: report.passes.length,
      violations: report.violations.map(issue => [
        issue.id,
        issue.nodes.map(node => node.target)
      ]),
      incomplete: report.incomplete.map(issue => issue.id)
    }
  })
  assert(result.passes > 0)
  assert.deepEqual(result.violations, [], name + ' accessibility violations')
  console.log(
    'PASS axe',
    name,
    result.passes,
    'checks. Needs review',
    result.incomplete
  )
}

const accessibility = async dir => {
  const site = join(dir, 'site')
  execFileSync(cli, ['--static-web', 'build', '.', '--out', site], {
    cwd: dir,
    env,
    stdio: 'inherit'
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 950, height: 780 },
      reducedMotion: 'reduce',
      colorScheme: 'light'
    })
    page.setDefaultTimeout(6000)
    const id = name => page.getByTestId(name)
    const button = name => page.getByRole('button', { name, exact: true })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pathToFileURL(join(site, 'index.html')).href)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Native controls'
    )
    await expect(
      page.getByRole('columnheader', { name: 'Field' })
    ).toBeVisible()
    await page.addScriptTag({
      path: fileURLToPath(import.meta.resolve('axe-core/axe.min.js'))
    })
    await expect(button('Notes Personal')).toBeVisible()
    await expect(page.getByRole('main')).toHaveAttribute('lang', 'en')
    const pin = page.getByRole('checkbox', { name: 'Pin' })
    await expect(pin).toBeVisible()
    await expect(button('Save')).toBeDisabled()
    await button('العربية').focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('searchbox', { name: 'Search' })).toBeFocused()
    await id('title').fill(' ')
    await expect(page.getByRole('alert')).toHaveText('Enter a title.')
    await id('title').fill('Review')
    await id('due').fill('2027-01-12')
    await expect(id('details')).toContainText('2027-01-12')
    const locale = await page.evaluate(() => {
      const amount = (lang, currency, decimal) =>
        new Intl.NumberFormat(lang, { style: 'currency', currency })
          .formatToParts(decimal)
          .filter(p => ['integer', 'fraction'].includes(p.type))
          .map(p => p.value)
      const day = timeZone =>
        new Intl.DateTimeFormat('en-CA', { timeZone, day: '2-digit' })
          .formatToParts(new Date('2027-01-12T00:30:00Z'))
          .find(p => p.type === 'day')?.value
      return {
        india: amount('en-IN', 'INR', '1.005'),
        yen: amount('ja-JP', 'JPY', '125.5'),
        dinar: amount('ar-KW-u-nu-latn', 'KWD', '3.4567'),
        east: day('Asia/Kolkata'),
        west: day('America/Los_Angeles')
      }
    })
    assert.deepEqual(locale, {
      india: ['1', '01'],
      yen: ['126'],
      dinar: ['3', '457'],
      east: '12',
      west: '11'
    })
    console.log(
      'PASS Chromium decimal currency formatting and time-zone rollover'
    )
    await pin.focus()
    await page.keyboard.press('Space')
    await expect(pin).toBeChecked()
    await expect(id('count')).toHaveText('1 selected')
    await page.keyboard.press('Tab')
    await expect(button('Save')).toBeFocused()
    await expect(button('Save')).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')
    await expect(id('result')).toHaveText('Review')
    await button('Clear').click()
    await expect(
      page.getByRole('alertdialog', { name: 'Clear draft?' })
    ).toBeVisible()
    await scan(page, 'confirmation')
    await page.keyboard.press('Escape')
    await expect(button('Clear')).toBeFocused()
    await expect(id('title')).toHaveValue('Review')
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme })
      await scan(page, scheme)
      for (const name of ['heading', 'count', 'save', 'discard', 'connection'])
        await contrast(id(name))
    }
    await page.setViewportSize({ width: 320, height: 740 })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '24px'
    })
    await button('العربية').click()
    await expect(page.getByRole('main')).toHaveCSS('direction', 'rtl')
    await expect(page.getByRole('searchbox', { name: 'بحث' })).toBeVisible()
    await expect(id('heading')).toHaveText('المكونات')
    await expect(page.getByRole('main')).toHaveAttribute('lang', 'ar')
    await expect(button('ملاحظات شخصي')).toBeVisible()
    await scan(page, 'compact RTL')
    await expect(id('compact')).toHaveText('2027-01-12')
    await expect(id('title')).toHaveValue('Review')
    await expect(id('title')).toHaveCSS('font-size', '24px')
    await id('title').fill('مراجعة ١٢٣')
    await id('title').press('Tab')
    await expect(id('title')).toHaveValue('مراجعة ١٢٣')
    await expect(id('due')).toHaveValue('2027-01-12')
    await expect(id('english')).toHaveAttribute('aria-pressed', 'false')
    await expect(id('arabic')).toHaveAttribute('aria-pressed', 'true')
    assert(
      await page.evaluate(
        () => matchMedia('(prefers-reduced-motion: reduce)').matches
      )
    )
    assert.deepEqual(
      await page
        .locator('main, main *')
        .evaluateAll(nodes =>
          nodes
            .filter(
              n =>
                n.clientWidth > 0 &&
                n.scrollWidth > n.clientWidth + 1 &&
                !n.matches('input')
            )
            .map(n => n.getAttribute('data-testid') || n.tagName)
        ),
      []
    )
    assert.deepEqual(errors, [])
    console.log(
      'PASS keyboard and dialog focus, accessible roles, live selection, date, contrast, dark RTL at 320px, 24px type and reduced motion'
    )
  } finally {
    await browser.close()
  }
}

const appKit = dir => {
  assert.equal(process.platform, 'darwin')
  const { result } = invoke(dir, 'bundle', 'build', 'macos')
  const app = join(dir, '.exact/build/macos/VezhamNativeCatalog.app')
  assert.equal(result.bundle, app)
  execFileSync('codesign', ['--verify', '--deep', '--strict', app])
  const binary = join(app, 'Contents/MacOS/VezhamNativeCatalog')
  const probe = (name, steps, labels) => {
    const file = join(dir, name + '.json')
    execFileSync(
      binary,
      [
        '--exact-background',
        '--exact-settings-dir',
        join(dir, name),
        '--exact-probe',
        file,
        '--exact-exit-after-probe',
        '--exact-script',
        steps.join(';')
      ],
      { timeout: 60000, stdio: 'inherit' }
    )
    const report = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(report.script.missed, [])
    assert.deepEqual(report.transport.violations, [])
    assert.equal(report.script.steps, steps.length)
    assert(Array.isArray(report.texts), name + ' missing AppKit text list')
    const texts = new Set(report.texts)
    for (const label of labels)
      assert(texts.has(label), name + ' missing ' + label)
    console.log('PASS AppKit catalog', name)
  }
  probe(
    'edit',
    [
      'type:title:Review',
      'press:save',
      'toggle:select',
      'press:arabic',
      'press:english'
    ],
    ['Native controls', '1 selected', 'Review', 'Field']
  )
  probe(
    'language',
    ['press:arabic', 'type:search:alert'],
    ['المكونات', 'لا توجد نتائج', 'مساحة العمل']
  )
}
const macOnly = process.argv[2] === '--macos'
assert.deepEqual(process.argv.slice(2), macOnly ? ['--macos'] : [])
for (const target of macOnly ? ['macos'] : ['macos', 'ios', 'android', 'web']) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'vx-native-catalog-'))
  try {
    stage(dir, target)
    if (macOnly) appKit(dir)
    if (target === 'web') {
      testBrowser(dir)
      await accessibility(dir)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
