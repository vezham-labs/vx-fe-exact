import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { workspaceContract } from './workspace-contract.mjs'

const reviewed = JSON.parse(
  readFileSync(
    new URL('../src/generated/openapi.v1.json', import.meta.url),
    'utf8'
  )
)
const changes = '/api/v1/workspaces/{workspace}/changes'
const mutations = '/api/v1/workspaces/{workspace}/mutations'
const fixture = () => {
  const doc = structuredClone(reviewed)
  const { Mutation, Changes } = doc.components.schemas
  return {
    doc,
    read: doc.paths[changes].get,
    write: doc.paths[mutations].post,
    mutation: Mutation.properties,
    feed: Changes.properties
  }
}

test('the schema routes match the native and web workspace transports', () => {
  assert.deepEqual(workspaceContract(reviewed), { changes, mutations })
  const { doc, read } = fixture()
  read.security = doc.security
  assert.deepEqual(workspaceContract(doc), { changes, mutations })
})
test('both operations require a bearer identity even when security is overridden', () => {
  for (const key of ['read', 'write']) {
    const f = fixture()
    f[key].security = []
    assert.throws(() => workspaceContract(f.doc), /requires a bearer identity/)
  }
  const { doc } = fixture()
  doc.security.push({})
  assert.throws(() => workspaceContract(doc), /requires a bearer identity/)
  doc.components.securitySchemes.TestIdentity.scheme = 'basic'
  assert.throws(() => workspaceContract(doc), /Expected HTTP bearer/)
})
test('workspace and pagination limits must fit the generated paths and cursor arithmetic', () => {
  for (const key of ['read', 'write']) {
    const f = fixture()
    f[key].parameters[0].schema.pattern = '.*'
    assert.throws(() => workspaceContract(f.doc), /workspace and cursor/)
  }
  const { doc, read } = fixture()
  read.parameters[1].schema.minimum = -1
  assert.throws(() => workspaceContract(doc), /workspace and cursor/)
  const { doc: large, feed } = fixture()
  feed.items.maxItems = 150
  assert.throws(() => workspaceContract(large), /page size/)
  feed.items.maxItems = 100
  feed.cursor.maximum += 1
  assert.throws(() => workspaceContract(large), /cursor range/)
})
test('a replay must use the same title, UUID and version constraints as the stored queue', () => {
  const { doc, mutation } = fixture()
  mutation.title.maxLength = 240
  assert.throws(() => workspaceContract(doc), /title constraints/)
  mutation.title.maxLength = 200
  delete mutation.operation_id.pattern
  assert.throws(() => workspaceContract(doc), /operation UUIDs/)
  const { doc: legacy, mutation: edit } = fixture()
  edit.base_version.minimum = 1
  assert.throws(() => workspaceContract(legacy), /base version/)
})
test('denial and conflict responses cannot be silently dropped or retyped', () => {
  for (const status of [401, 403, 409, 422]) {
    const { doc, write } = fixture()
    delete write.responses[status]
    assert.throws(() => workspaceContract(doc), /missing HTTP/)
  }
  const { doc, write } = fixture()
  write.responses[409] = write.responses[200]
  assert.throws(() => workspaceContract(doc), /Expected JSON Conflict/)
})
test('the reviewed document must not load another document during generation', () => {
  const { doc } = fixture()
  doc.components.schemas.Changes.properties.items.items.$ref =
    './outside.json#/Todo'
  assert.throws(() => workspaceContract(doc), /local schema reference/)
})
