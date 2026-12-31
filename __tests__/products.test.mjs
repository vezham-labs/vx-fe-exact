import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

import { buildAdapter, registry } from '../vx/tools/native-kit/registry.mjs'

it.each(registry(process.cwd()))(
  'binds $name to its private shared rules and isolated preview',
  row => {
    const pkg = JSON.parse(
      readFileSync(
        join('packages/vx/products', row.name, 'package.json'),
        'utf8'
      )
    )
    expect(pkg).toMatchObject({ name: row.shared, private: true })
    const preview = buildAdapter(row, 'macos', 'preview')
    expect(preview).toMatchObject({
      storage: 'memory',
      grants: [],
      capabilities: [],
      transport: 'none',
      identity: 'none'
    })
    expect(preview.applicationId).not.toBe(row.applicationId)
  }
)
