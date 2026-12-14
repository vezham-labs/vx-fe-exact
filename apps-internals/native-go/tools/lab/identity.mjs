import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { isIPv4 } from 'node:net'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const identity = (dir, ip) => {
  process.umask(0o077)
  if (ip) assert(isIPv4(ip))
  mkdirSync(dir, { mode: 0o700 })
  const key = join(dir, 'local.key')
  const cert = join(dir, 'local.crt')
  const config = join(dir, 'identity.conf')
  writeFileSync(
    config,
    '[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=' +
      (ip ? 'serverAuth\nsubjectAltName=IP:' + ip : 'clientAuth') +
      '\n'
  )
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:prime256v1',
        '-x509',
        '-nodes',
        '-days',
        '1',
        '-subj',
        ip ? '/CN=preview' : '/CN=simulator',
        '-config',
        config,
        '-keyout',
        key,
        '-out',
        cert
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    )
    chmodSync(key, 0o600)
    return new X509Certificate(readFileSync(cert)).raw.toString('base64')
  } finally {
    rmSync(config, { force: true })
  }
}
export const trust = (dir, encoded) => {
  const peer = new X509Certificate(Buffer.from(encoded, 'base64'))
  assert.equal(peer.raw.toString('base64'), encoded)
  writeFileSync(join(dir, 'peer.crt'), peer.toString(), {
    flag: 'wx',
    mode: 0o600
  })
}
if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [op, dir, value] = process.argv.slice(2)
  if (op === 'init') console.log(identity(dir, value))
  else if (op === 'trust') trust(dir, value)
  else throw Error('Specify init or trust and a private temporary directory')
}
