import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  checkControls,
  stageNativeUI
} from '../../../../../vx/tools/native-kit/exact3-stage.mjs'
import {
  cli,
  env,
  invoke,
  prepareAndroidTools
} from '../../../../../vx/tools/native-kit/exact3.mjs'
import { playgroundSources } from './inputs.mjs'

const source = import.meta.dirname
const out = resolve(source, '../../../../../dist/native-playground')
const preview = process.argv[2] === '--preview'
assert.deepEqual(process.argv.slice(2), preview ? ['--preview'] : [])
const staged = mkdtempSync(join(tmpdir(), 'vx-playground-'))

const buildPage = dir => {
  const site = join(dir, 'site')
  execFileSync(cli, ['--static-web', 'build', '.', '--out', site], {
    cwd: dir,
    env,
    stdio: 'inherit'
  })
  const html = readFileSync(join(site, 'index.html'), 'utf8')
  // vx-bot/NOTE: Inline the SDK's single generated module for offline file URLs. Fail closed on a different layout.
  const modules = [
    ...html.matchAll(/import\("\/(assets\/app\.[a-f0-9]+\.mjs)"\)/g)
  ]
  assert.equal(modules.length, 1)
  const file = modules[0][1]
  const bytes = readFileSync(join(site, file)).toString('base64')
  return html.replace('/' + file, 'data:text/javascript;base64,' + bytes)
}

const inspect = async (page, state) => {
  const report = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
      }
    })
    return {
      checks: r.passes.length,
      manual: r.incomplete.map(c => c.id),
      failures: r.violations.map(c => [c.id, c.nodes.map(n => n.target)]),
      overflow: document.documentElement.scrollWidth > innerWidth
    }
  })
  assert.equal(report.overflow, false, state)
  assert(report.checks > 0)
  assert.deepEqual(report.failures, [])
  console.log(
    'PASS',
    state,
    report.checks,
    'axe checks. Manual review',
    report.manual
  )
}

const browserChecks = async file => {
  const browser = await chromium.launch()
  try {
    for (const width of [1024, 375]) {
      const page = await browser.newPage({
        viewport: { width, height: 790 },
        colorScheme: width === 375 ? 'dark' : 'light',
        offline: true,
        reducedMotion: 'reduce'
      })
      page.setDefaultTimeout(5000)
      const issues = []
      page.on('pageerror', error => issues.push(error.message))
      page.on('request', req => {
        if (/^https?:/.test(req.url())) issues.push('Unexpected request')
      })
      const id = name => page.getByTestId(name)
      const press = name => id(name).click()
      const draft = id('title')
      await page.goto(pathToFileURL(file).href)
      await page.addScriptTag({
        path: fileURLToPath(import.meta.resolve('axe-core/axe.min.js'))
      })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Native Playground'
      )
      await expect(id(width === 375 ? 'compact' : 'rail')).toBeVisible()
      await expect(id('save')).toBeDisabled()
      await draft.fill('   ')
      await expect(id('invalid')).toBeVisible()
      await draft.fill('x'.repeat(97))
      await expect(id('save')).toBeDisabled()
      await draft.fill('Plan   review')
      await id('due').fill('2027-02-18')
      await press('select')
      await press('save')
      await expect(id('saved')).toHaveText('Plan review')
      await expect(id('pinned')).toBeVisible()
      await expect(page.getByText('2027-02-18', { exact: true })).toBeVisible()
      await inspect(page, 'form ' + width)
      await press('ask')
      await expect(page.getByRole('alertdialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(id('ask')).toBeFocused()
      await expect(draft).toHaveValue('Plan   review')
      await id('people').focus()
      await page.keyboard.press('Enter')
      await expect(id('people')).toHaveAttribute('aria-selected', 'true')
      await press('reverse')
      await expect(
        page.locator('[data-testid^=person-]').first()
      ).toContainText('Sam Reed')
      await id('search').fill(' Nobody ')
      await expect(id('no-contacts')).toBeVisible()
      await press('no-contacts-action')
      await id('search').fill('mAyA')
      await expect(id('count')).toHaveText('1 person')
      await press('person-2')
      await expect(id('picked')).toHaveText('Maya Ravi')
      await inspect(page, 'directory ' + width)
      await press('locale')
      await expect(page.getByRole('main')).toHaveAttribute('lang', 'ta')
      await expect(id('heading')).toHaveText('கூறுகளின் காட்சி')
      await page.setViewportSize({
        width: width === 375 ? 1024 : 375,
        height: 790
      })
      await expect(id(width === 375 ? 'rail' : 'compact')).toBeVisible()
      await expect(id('picked')).toHaveText('Maya Ravi')
      await press('form')
      await expect(draft).toHaveValue('Plan   review')
      await expect(id('due')).toHaveValue('2027-02-18')
      await inspect(page, 'Tamil after resize ' + width)
      await press('locale')
      await press('states')
      for (const mode of ['empty', 'loading', 'error']) await press(mode)
      await expect(page.getByRole('alert')).toContainText('draft')
      await press('feedback-action')
      await expect(id('feedback')).toHaveText('All changes are saved.')
      await press('profile')
      await press('network')
      await expect(id('connection')).toHaveText('Offline')
      await inspect(page, 'workspace ' + width)
      await press('sign-out')
      await press('sign-in')
      await press('form')
      await press('ask')
      await press('confirm-action')
      await expect(draft).toHaveValue('')
      await expect(id('saved')).toHaveCount(0)
      await page.reload()
      await expect(id('form')).toHaveAttribute('aria-selected', 'true')
      assert.deepEqual(issues, [])
      await page.close()
    }
  } finally {
    await browser.close()
  }
}

try {
  if (!preview) prepareAndroidTools(staged)
  for (const host of preview ? ['web'] : ['ios', 'android', 'macos', 'web']) {
    const dir = join(staged, host)
    mkdirSync(dir)
    copyFileSync(join(source, 'app.json'), join(dir, 'app.json'))
    const inputs = playgroundSources(
      readFileSync(join(source, 'app.contract'), 'utf8')
    )
    for (const [file, bytes] of Object.entries(inputs))
      writeFileSync(join(dir, file), bytes)
    copyFileSync(
      join(source, '../patterns.contract'),
      join(dir, 'patterns.contract')
    )
    stageNativeUI(dir, host)
    renameSync(join(dir, 'ui.contract'), join(dir, 'index.contract'))
    const { result } = invoke(dir, 'strict', 'check', host, '--strict')
    assert(result.ok)
    assert.deepEqual(result.holes, [])
    if (!preview) checkControls(source, dir, host, invoke)
    if (host === 'web') {
      const html = buildPage(dir)
      const file = join(dir, 'preview.html')
      writeFileSync(file, html)
      if (!preview) await browserChecks(file)
      mkdirSync(out, { recursive: true })
      writeFileSync(join(out, 'index.html'), html)
      console.log('Open', join(out, 'index.html'))
    }
  }
} finally {
  rmSync(staged, { recursive: true, force: true })
}
