import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { checkContract } from './contract.mjs'

const raw = readFileSync(
  new URL('../src/generated/crm.openapi.v1.json', import.meta.url),
  'utf8'
)
const contact = '/api/v1/workspaces/{workspace}/crm/contacts/{contact}'
const rejected = change => {
  const doc = JSON.parse(raw)
  checkContract(doc)
  change(doc, doc.paths[contact], doc.components.schemas)
  assert.throws(() => checkContract(doc))
}

test('preserves workspace, browser and native identity bindings', () => {
  rejected(doc => (doc.security[1] = { NativeBearer: [] }))
  rejected(
    doc => (doc.components.securitySchemes.LoginGeneration.name = 'Other')
  )
  rejected((doc, route) => (route.post.security = []))
  rejected((doc, route) => route.get.parameters.pop())
  rejected(doc => (doc.paths['/auth/native/{workspace}/crm'].get.security = []))
  rejected((doc, route, s) => s.Access.properties.ttlMs.maximum++)
})
test('preserves read, replay and conflict behavior', () => {
  rejected((doc, route) => delete route.post.responses[422])
  rejected(
    (doc, route) => (route.post.responses[409] = route.post.responses[200])
  )
  rejected((doc, route, s) => s.Receipt.required.pop())
  rejected(
    (doc, route, s) => (s.ContactNote.properties.role = { type: 'string' })
  )
  rejected((doc, route, s) => (s.Receipt.properties.version.minimum = 0))
})
test('rejects incompatible queue and service limits', () => {
  rejected((doc, route, s) => s.Edit.properties.base.maximum++)
  rejected(
    (doc, route, s) => (s.Edit.properties.note['x-max-utf16-units'] = 241)
  )
  rejected((doc, route, s) => (s.Edit.additionalProperties = true))
  rejected((doc, route, s) => s.Contact.maximum++)
  rejected((doc, route, s) => (s.Operation.pattern = '.*'))
})
