import assert from 'node:assert/strict'
import { X509Certificate, createPrivateKey } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:https'
import { isIPv4 } from 'node:net'

export const previewHost = name => {
  assert.equal(typeof name, 'string')
  assert(name.length <= 253 && name.includes('.') && !isIPv4(name))
  assert(
    name
      .split('.')
      .every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)),
    'Configure only a trusted private DNS name'
  )
  return name
}

export const privateAddress = address => {
  assert(isIPv4(address), 'Specify a private IPv4 interface')
  const [a, b] = address.split('.').map(Number)
  assert(
    a === 10 ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168) ||
      address === '127.0.0.1',
    'Refusing a public or wildcard listener'
  )
  return address
}

// vx-bot/NOTE: The signed client declares the worker hostname. No invitation can override it.
export const transport = (client, env = process.env) => {
  if (!client.httpsHost) {
    assert(!env.VX_PREVIEW_ADDRESS, 'The client was built for loopback only')
    return {}
  }
  const hostname = previewHost(client.httpsHost)
  const address = privateAddress(env.VX_PREVIEW_ADDRESS)
  const file = env.VX_PREVIEW_TLS_KEY
  assert(
    file && env.VX_PREVIEW_TLS_CERT,
    'Set the private TLS key and certificate file paths'
  )
  const stat = statSync(file)
  assert(
    stat.isFile() && (stat.mode & 0o077) === 0,
    'Use an owner-only private key file'
  )
  const key = readFileSync(file),
    cert = readFileSync(env.VX_PREVIEW_TLS_CERT)
  const leaf = new X509Certificate(cert)
  assert(
    leaf.checkHost(hostname, { subject: 'never' }),
    'TLS certificate does not cover the installed client hostname'
  )
  assert(
    leaf.checkPrivateKey(createPrivateKey(key)),
    'TLS certificate and key differ'
  )
  assert(
    Date.parse(leaf.validFrom) <= Date.now() &&
      Date.now() < Date.parse(leaf.validTo),
    'TLS certificate outside its validity period'
  )
  return {
    address,
    hostname,
    createListener: (options, handler) =>
      createServer({ ...options, minVersion: 'TLSv1.2', key, cert }, handler)
  }
}
