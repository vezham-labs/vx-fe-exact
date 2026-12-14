import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const testCertificate = t => {
  const dir = mkdtempSync(join(tmpdir(), 'go-tls-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const key = join(dir, 'ephemeral.key'),
    cert = join(dir, 'ephemeral.pem')
  const host = 'worker.example.invalid'
  const config = join(dir, 'test.conf')
  writeFileSync(
    config,
    '[req]\ndistinguished_name=subject\nx509_extensions=ext\n[subject]\n[ext]\nsubjectAltName=DNS:' +
      host +
      '\n'
  )
  execFileSync(
    'openssl',
    [
      'req',
      '-new',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-x509',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=' + host,
      '-config',
      config
    ],
    { stdio: 'ignore' }
  )
  chmodSync(key, 0o600)
  return { key, cert, host }
}
