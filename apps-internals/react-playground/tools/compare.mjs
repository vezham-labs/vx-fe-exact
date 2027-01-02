import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { titleLimit } from '@vx/playground/save'

const out = join(import.meta.dirname, '../test-output/review')
const inspect = async frame => {
  const issues = await frame.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
      }
    })
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      violations: result.violations.map(rule => [
        rule.id,
        rule.nodes.map(n => n.target)
      ])
    }
  })
  assert.deepEqual(issues, { overflow: false, violations: [] })
}

export const compare = async url => {
  mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  try {
    for (const width of [2080, 751]) {
      const page = await browser.newPage({
        viewport: { width, height: 790 },
        colorScheme: width > 800 ? 'light' : 'dark',
        reducedMotion: 'reduce'
      })
      page.setDefaultTimeout(8000)
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text())
      })
      await page.goto(url)
      const [web, native] = page.frames().filter(f => f.parentFrame())
      assert(web && native)
      const frames = [web, native]
      for (const frame of frames) {
        await expect(frame.getByTestId('heading')).toHaveText(
          frame === web ? 'React Playground' : 'Native Playground'
        )
        await frame.addScriptTag({
          path: fileURLToPath(import.meta.resolve('axe-core/axe.min.js'))
        })
        const id = key => frame.getByTestId(key)
        await id('title').fill('x'.repeat(titleLimit + 1))
        await expect(id('save')).toBeDisabled()
        await id('title').fill('Prepare   launch notes')
        await id('select').click()
        await id('save').click()
        await expect(id('saved')).toHaveText('Prepare launch notes')
        await expect(id('pinned')).toBeVisible()
        if (frame === web)
          await expect(native.getByTestId('title')).toHaveValue('')
        await inspect(frame)
      }
      await page.screenshot({ path: join(out, 'tasks-' + width + '.png') })
      for (const frame of frames) {
        const id = key => frame.getByTestId(key)
        await id('people').click()
        await id('reverse').click()
        await id('search').fill('Maya')
        await id('person-2').click()
        await expect(id('picked')).toHaveText('Maya Ravi')
        await inspect(frame)
        await id('states').click()
        await id('error').click()
        await id('feedback-action').click()
        await expect(id('feedback')).toHaveText('All changes are saved.')
        await inspect(frame)
        await id('profile').click()
        await id('network').click()
        await expect(id('connection')).toHaveText('Offline')
        await id('locale').click()
        await inspect(frame)
        await id('form').click()
        await expect(id('heading')).toHaveText('கூறுகளின் காட்சி')
        await expect(id('saved')).toHaveText('Prepare launch notes')
        await inspect(frame)
      }
      await page.screenshot({ path: join(out, 'tamil-' + width + '.png') })
      // vx-bot/NOTE: A task can have an unsaved due date or pin before the first keystroke.
      for (const frame of frames) {
        const id = key => frame.getByTestId(key)
        await id('reset').click()
        const original = await id('due').inputValue()
        for (const field of ['due', 'select']) {
          if (field === 'due') await id('due').fill('2028-02-29')
          else await id('select').click()
          await id('profile').click()
          await expect(id('forget')).toBeEnabled()
          await id('forget').click()
          await expect(id('forget')).toBeDisabled()
          await id('form').click()
          await expect(id('due')).toHaveValue(original)
          await id('title').fill('x'.repeat(titleLimit))
          await id('save').click()
          await expect(id('saved')).toHaveText('x'.repeat(titleLimit))
          await expect(id('pinned')).toHaveCount(0)
          await id('reset').click()
        }
      }
      assert.deepEqual(errors, [])
      console.log('PASS both Playgrounds', width, '10 accessibility scans')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
