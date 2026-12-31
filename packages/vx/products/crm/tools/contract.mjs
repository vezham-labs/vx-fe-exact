import assert from 'node:assert/strict'

const ref = name => ({ $ref: '#/components/schemas/' + name })
const pathParam = (name, schema) => ({
  name,
  in: 'path',
  required: true,
  schema: ref(schema)
})
const path = '/api/v1/workspaces/{workspace}/crm/contacts/{contact}'
const access = '/auth/native/{workspace}/crm'
const workspace = pathParam('workspace', 'Workspace')
const object = (schema, keys) => {
  assert.equal(schema.type, 'object')
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(Object.keys(schema.properties).sort(), keys.toSorted())
  assert.deepEqual(schema.required.toSorted(), keys.toSorted())
}

// vx-bot/NOTE: Numeric limits, route bindings and authentication do not survive type generation.
export const checkContract = doc => {
  assert.equal(doc.openapi, '3.1.0')
  assert.match(doc.info.version, /^1\./)
  const { schemas: s, securitySchemes: auth } = doc.components
  const contact = doc.paths[path]
  const session = doc.paths[access].get
  const { get, post } = contact
  assert.deepEqual(doc.security, [
    { BrowserSession: [], LoginGeneration: [] },
    { NativeBearer: [], BoundAccount: [], BoundRole: [] },
    { LocalTestBearer: [] }
  ])
  assert.deepEqual(session.security, [{ NativeBearer: [] }])
  for (const name of ['NativeBearer', 'LocalTestBearer']) {
    assert.equal(auth[name].type, 'http')
    assert.equal(auth[name].scheme, 'bearer')
  }
  for (const [key, name] of Object.entries({
    BrowserSession: '__Host-vx-todos',
    LoginGeneration: 'Exact-Login',
    BoundAccount: 'X-Vx-Account',
    BoundRole: 'X-Vx-Role'
  }))
    assert.deepEqual(auth[key], {
      type: 'apiKey',
      in: key === 'BrowserSession' ? 'cookie' : 'header',
      name
    })
  assert.equal(contact.parameters, undefined)
  for (const op of [get, post]) {
    assert.equal(op.security, undefined)
    assert.deepEqual(op.parameters, [
      workspace,
      pathParam('contact', 'Contact')
    ])
  }
  assert.deepEqual(session.parameters, [workspace])
  for (const [op, id, ok] of [
    [get, 'readContactNote', 'ContactNote'],
    [post, 'writeContactNote', 'Receipt'],
    [session, 'getCRMAccess', 'Access']
  ]) {
    assert.equal(op.operationId, id)
    for (const status of [401, 403, 503])
      assert(op.responses[status], id + ' missing ' + status)
    assert.deepEqual(
      op.responses[200].content['application/json'].schema,
      ref(ok)
    )
  }
  assert.equal(post.requestBody.required, true)
  assert.deepEqual(
    post.requestBody.content['application/json'].schema,
    ref('Edit')
  )
  assert.deepEqual(
    post.responses[409].content['application/json'].schema,
    ref('ContactNote')
  )
  for (const status of [400, 415, 422]) assert(post.responses[status])
  assert.deepEqual(s.Account, {
    type: 'string',
    pattern: '^[a-z][a-z0-9-]{0,62}$'
  })
  assert.deepEqual(s.Workspace, s.Account)
  assert.deepEqual(s.Role, { type: 'string', enum: ['reader', 'editor'] })
  assert.deepEqual(s.Operation, {
    type: 'string',
    pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
  })
  const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum })
  assert.deepEqual(s.Contact, integer(1, 10000))
  const fields = ['workspace', 'account', 'role', 'contact', 'version', 'note']
  object(s.ContactNote, fields)
  object(s.Receipt, [...fields, 'operation'])
  object(s.Edit, ['operation', 'base', 'note'])
  object(s.Access, ['accountId', 'workspaceId', 'role', 'ttlMs'])
  assert.deepEqual(s.Access.properties, {
    accountId: ref('Account'),
    workspaceId: ref('Workspace'),
    role: ref('Role'),
    ttlMs: integer(1, 900000)
  })
  assert.deepEqual(
    s.Edit.properties.base,
    integer(0, Number.MAX_SAFE_INTEGER - 1)
  )
  for (const model of [s.Edit, s.Receipt, s.ContactNote]) {
    const p = model.properties
    assert.equal(p.note.type, 'string')
    assert.equal(p.note.pattern, '^[^\\u0000]*$')
    assert.equal(p.note.maxLength, 240)
    assert.equal(p.note['x-max-utf16-units'], 240)
    assert.equal(p.note.minLength ?? 0, model === s.ContactNote ? 0 : 1)
    if (model !== s.ContactNote) assert.deepEqual(p.operation, ref('Operation'))
    if (model === s.Edit) continue
    assert.deepEqual(p.workspace, ref('Workspace'))
    assert.deepEqual(p.account, ref('Account'))
    assert.deepEqual(p.contact, ref('Contact'))
    assert.deepEqual(
      p.role,
      model === s.Receipt ? { type: 'string', enum: ['editor'] } : ref('Role')
    )
    assert.deepEqual(
      p.version,
      integer(model === s.Receipt ? 1 : 0, Number.MAX_SAFE_INTEGER)
    )
  }
}
