import assert from 'node:assert/strict'

// vx-bot/NOTE: These constraints affect the transport and the offline queue but disappear from the generated TypeScript.
export const workspaceId = /^[a-z][a-z0-9-]{0,62}$/
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const integer = minimum => ({
  type: 'integer',
  minimum,
  maximum: Number.MAX_SAFE_INTEGER
})
const workspace = {
  name: 'workspace',
  in: 'path',
  required: true,
  schema: { type: 'string', pattern: workspaceId.source }
}
const after = { name: 'after', in: 'query', schema: integer(0) }
const bearer = [{ TestIdentity: [] }]

const operation = (doc, method, id, parameters, statuses) => {
  const matches = Object.entries(doc.paths).filter(
    ([, entry]) => entry[method]?.operationId === id
  )
  assert.equal(matches.length, 1, 'Expected one ' + id + ' route')
  const [path, route] = matches[0]
  const op = route[method]
  assert.match(path, /^\/api\/v1\/workspaces\/\{workspace\}\/[a-z-]+$/)
  assert.deepEqual(
    Object.hasOwn(op, 'security') ? op.security : doc.security,
    bearer,
    id + ' requires a bearer identity'
  )
  assert.deepEqual(
    route.parameters ?? [],
    [],
    id + ' must declare parameters on the operation'
  )
  assert.deepEqual(
    op.parameters,
    parameters,
    id + ' workspace and cursor constraints changed'
  )
  for (const status of statuses)
    assert(op.responses[status], id + ' missing HTTP ' + status)
  return { path, op }
}
const jsonBody = (response, name) => {
  assert.equal(
    response.content['application/json']?.schema?.$ref,
    '#/components/schemas/' + name,
    'Expected JSON ' + name
  )
}

const checkReferences = value => {
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' || key === '$dynamicRef')
      assert.match(
        child,
        /^#\/components\/schemas\/[A-Za-z0-9_-]+$/,
        'Expected a local schema reference'
      )
    else checkReferences(child)
  }
}

export const workspaceContract = doc => {
  checkReferences(doc)
  assert.equal(doc.openapi, '3.1.0')
  assert.deepEqual(
    doc.components.securitySchemes.TestIdentity,
    { type: 'http', scheme: 'bearer' },
    'Expected HTTP bearer test identities'
  )
  const read = operation(
    doc,
    'get',
    'listChanges',
    [workspace, after],
    [200, 401, 403]
  )
  const write = operation(
    doc,
    'post',
    'applyMutation',
    [workspace],
    [200, 400, 401, 403, 409, 422]
  )
  assert.equal(write.op.requestBody.required, true, 'Mutation body is required')
  jsonBody(write.op.requestBody, 'Mutation')
  jsonBody(write.op.responses[200], 'Todo')
  jsonBody(write.op.responses[409], 'Conflict')
  jsonBody(read.op.responses[200], 'Changes')
  const { Todo, Mutation, Changes } = doc.components.schemas
  for (const row of [Todo, Mutation]) {
    assert.deepEqual(
      row.properties.title,
      { type: 'string', minLength: 1, maxLength: 200 },
      'Todo title constraints changed'
    )
    assert.deepEqual(
      row.properties.resource_id,
      { type: 'string', format: 'uuid', pattern: uuid.source },
      'Expected lowercase Todo UUIDs'
    )
    assert.deepEqual(
      row.properties.version,
      integer(1),
      'Todo version range changed'
    )
  }
  assert.deepEqual(
    Mutation.properties.operation_id,
    Mutation.properties.resource_id,
    'Expected lowercase operation UUIDs'
  )
  assert.deepEqual(
    Mutation.properties.base_version,
    integer(0),
    'Todo base version range changed'
  )
  assert.deepEqual(
    Changes.properties.cursor,
    integer(0),
    'Todo cursor range changed'
  )
  assert.equal(Changes.properties.items.maxItems, 100, 'Todo page size changed')
  return { changes: read.path, mutations: write.path }
}
