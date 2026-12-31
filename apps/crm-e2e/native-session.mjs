import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'

import { nativeIssuer } from '../../vx/tools/native/host-tests/account-issuer.mjs'

// vx-bot/NOTE: Protocol check for a public client. Only the local issuer returns
// its callback URL in a response body. A signed app needs the platform browser.
const client = 'crm-lab'
const random = () => randomBytes(32).toString('base64url')
export const crmClient = origin => {
  const secret = random()
  const native = nativeIssuer(origin, secret, [client], 'crm')
  const resource = origin + '/api/v1'
  const grant = {
    ...native,
    policy: address => ({
      client_ids: [client],
      resource,
      introspection_endpoint: address + '/introspect',
      introspection_client_id: 'todos-api',
      introspection_secret: secret
    })
  }
  const authorize = async (issuer, subject = 'subject-01') => {
    assert.match(issuer, /^http:\/\/127\.0\.0\.1:\d+$/)
    assert(['subject-01', 'subject-02'].includes(subject))
    native.next.subject = subject
    const state = random(),
      verifier = random()
    const redirect = 'app.vezham.crm.exact3.lab:/oauth'
    const common = { client_id: client, redirect_uri: redirect, resource }
    const query = new URLSearchParams({
      ...common,
      state,
      response_type: 'code',
      scope: 'crm.read crm.write',
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url')
    })
    const options = { redirect: 'error', signal: AbortSignal.timeout(30000) }
    const auth = await fetch(issuer + '/authorize?' + query, options)
    if (auth.status !== 200)
      throw new Error('Unexpected authorization status ' + auth.status)
    const back = new URL(await auth.text())
    assert(
      back.protocol + back.pathname === redirect &&
        back.searchParams.get('state') === state &&
        back.searchParams.get('iss') === issuer
    )
    const post = (path, body) =>
      fetch(issuer + path, {
        ...options,
        method: 'POST',
        body: new URLSearchParams(body)
      })
    const issued = Math.floor(Date.now() / 1000) * 1000
    const token = await post('/token', {
      ...common,
      grant_type: 'authorization_code',
      code: back.searchParams.get('code'),
      code_verifier: verifier
    })
    assert.equal(token.status, 200)
    const {
      access_token: access,
      token_type: type,
      expires_in: ttl
    } = await token.json()
    assert(
      typeof access === 'string' &&
        /^[a-zA-Z0-9_-]{43}$/.test(access) &&
        type === 'Bearer'
    )
    assert(Number.isSafeInteger(ttl) && ttl > 0 && ttl <= 900)
    return {
      access,
      expires: issued + ttl * 1000,
      revoke: async () => {
        const revoked = await post('/revoke', {
          client_id: client,
          token: access,
          token_type_hint: 'access_token'
        })
        assert.equal(revoked.status, 200)
      }
    }
  }
  return {
    grant,
    authorize,
    exercise: async issuer => {
      const { access, revoke } = await authorize(issuer)
      const options = { redirect: 'error', signal: AbortSignal.timeout(30000) }
      const headers = { Authorization: 'Bearer ' + access }
      const profile = await fetch(origin + '/auth/native/north/crm', {
        ...options,
        headers
      })
      if (profile.status !== 200)
        throw new Error('Unexpected profile status ' + profile.status)
      const { accountId, role, workspaceId, ttlMs } = await profile.json()
      assert(
        accountId === 'alice' &&
          role === 'editor' &&
          workspaceId === 'north' &&
          ttlMs > 0
      )
      const path = resource + '/workspaces/north/crm/contacts/1'
      const note = edit =>
        fetch(path, {
          ...options,
          headers: {
            ...headers,
            'X-Vx-Account': accountId,
            'X-Vx-Role': role,
            'Content-Type': 'application/json'
          },
          method: edit ? 'POST' : 'GET',
          body: edit ? JSON.stringify(edit) : undefined
        })
      const before = await note()
      assert.equal(before.status, 200)
      const received = await before.json()
      assert.equal(received.note, 'Send quote')
      assert.equal(received.version, 2)
      const edit = {
        note: 'Call on Friday',
        base: received.version,
        operation: randomUUID()
      }
      const accepted = await note(edit)
      assert.equal(accepted.status, 200)
      assert.equal((await accepted.json()).version, 3)
      await revoke()
      assert.equal((await note()).status, 401)
      assert.equal(
        (await note({ ...edit, base: 3, operation: randomUUID() })).status,
        401
      )
      assert.equal(native.checks.revoked, 1)
      native.verify()
    }
  }
}
