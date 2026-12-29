import { expect } from '@playwright/test'
import assert from 'node:assert/strict'

export const inspect = async (page, state) => {
  const viewport = page.locator('meta[name="viewport"]')
  await expect(viewport).toHaveCount(1)
  const content = await viewport.getAttribute('content')
  assert.match(content, /width\s*=\s*device-width/i)
  assert.doesNotMatch(content, /maximum-scale|user-scalable\s*=\s*(?:0|no)/i)
  await expect(page.getByRole('main')).toHaveCount(1)
  const scan = await page.evaluate(async () => {
    await document.fonts.ready
    const { violations, incomplete, passes } = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: [
          'wcag2a',
          'wcag2aa',
          'wcag21a',
          'wcag21aa',
          'wcag22aa',
          'best-practice'
        ]
      }
    })
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      passed: passes.length,
      incomplete: incomplete.map(rule => rule.id),
      violations: violations.flatMap(rule =>
        rule.nodes.map(node => ({
          id: rule.id,
          target: node.target,
          reason: node.failureSummary
        }))
      )
    }
  })
  assert(scan.passed > 0, 'No automated checks ran')
  return { state, ...scan }
}
