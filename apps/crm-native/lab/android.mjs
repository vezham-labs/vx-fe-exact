import assert from 'node:assert/strict'

import { androidInteraction } from '../../../vx/tools/native-kit/testing/interaction-android.mjs'

export const exercise = androidInteraction(
  'crm',
  async ({ has, untilVisible, press, expect, capture, type, load }) => {
    expect('Vezham CRM', '10000 contacts')
    expect('open-1', 'open-8')
    assert.equal(has('previous').enabled, 'false')
    // vx-bot/NOTE: Check the first page and button position before the first tap.
    const first = has('next').bounds
    await load()
    assert.equal(has('next').bounds, first)
    await press('next', 'Next', 'open-9')
    assert.equal(has('previous').enabled, 'true')
    await press('open-9', 'Mira Rao 9')
    expect('#/north/9')
    await press('back', 'Back')
    await press('previous', 'Previous', 'open-1')
    await press('sort', 'ID ↑', 'open-10000')
    await press('open-10000', 'Lina Roy 10000')
    expect('#/north/10000')
    await press('back', 'Back')
    await press('filter', 'Leads', '3334 contacts')
    expect('3334 contacts')
    await type('search', 'Name or company', 'Canopy')
    await untilVisible('667 contacts')
    expect('667 contacts')
    await press('workspace', 'North')
    expect('Viewer')
    await press('workspace', 'South')
    expect('Editor')
    await press('open-1', 'Mira Rao')
    expect('#/north/1')
    await type('draft', 'New note', 'Send quote')
    capture('directory')
    await press('save', 'Save offline', 'Test conflict')
    expect('Send quote', 'Test conflict')
    await press('attach', 'Attach .txt', 'brief.txt')
    expect('brief.txt')
    await press('conflict', 'Test conflict', 'Keep mine')
    expect('Send quote', 'Follow up on Friday', 'Keep mine', 'Use remote')
    capture('conflict')
    await press('theirs', 'Use remote', 'Save offline')
    expect('Save offline', 'Follow up on Friday', 'brief.txt', 'Send quote')
    assert(!has('sync', 'Sync'))
    capture('resolved')
    await press('workspace', 'North')
    expect('Viewer')
    await press('open-1', 'Sam Lee')
    expect('#/south/1')
    assert(
      !has(
        'Save offline',
        'New note',
        'Send quote',
        'brief.txt',
        'Follow up on Friday'
      )
    )
    await press('workspace', 'South')
    await press('locale', 'ES')
    expect('10000 contactos')
    await press('open-1', 'Mira Rao')
    expect('Guardar', 'Send quote', 'Follow up on Friday')
    await press('locale', 'EN')
    await type('draft', 'New note', 'Keep this')
    await press('save', 'Save offline', 'Test conflict')
    await press('conflict', 'Test conflict', 'Keep mine')
    await press('mine', 'Keep mine', 'Save offline')
    expect('Save offline', 'Keep this', 'Send quote')
    assert(!has('sync', 'Sync'))
    capture('returned')
  }
)
