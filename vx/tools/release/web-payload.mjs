import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// vx-bot/NOTE: Only the prerendered TanStack match time may change. Never rewrite the files we deploy.
const routeTime = /(\$R\[\d+\]=\{i:"[^"]+",u:)\d{13}(?=,s:"success",ssr:!0\})/gu

// vx-bot/NOTE: A nested Nx build can inherit development mode. Check both split and bundled React.
const debugChunk =
  /^(?:react(?:-dom(?:-client)?|-jsx-dev-runtime)?\.development|(?:BaseTanStackRouter)?DevtoolsPanel(?:Component)?)(?:-[\w-]+)?\.m?js$/i
const checkScript = (name, file, bytes) => {
  if (!/\.m?js$/i.test(name)) return
  const devReact =
    bytes.includes('react-jsx-dev-runtime.development') ||
    (bytes.includes('Download the React DevTools') &&
      bytes.includes('React has detected a change in the order of Hooks'))
  assert(
    !debugChunk.test(name) && !devReact,
    'Development runtime or developer tools in public build: ' + file
  )
}

// vx-bot/NOTE: The pilot's Vite output includes its public app identity in the JS environment object.
const appIdPattern =
  /(?:^|[,{])\s*["']?V_APP_ID["']?\s*:\s*([`"'])([a-zA-Z0-9._-]+)\1/g
export const webPayload = (root, expectedId) => {
  const ids = new Set()
  assert(lstatSync(root).isDirectory(), 'Expected a public directory')
  const files = []
  const visit = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        visit(path)
        continue
      }
      const file = relative(root, path).split(sep).join('/')
      assert(entry.isFile(), 'Unexpected link or device in ' + file)
      assert(
        !/(\.tsbuildinfo|\.d\.[cm]?ts(?:\.map)?)$/i.test(file),
        'Compiler output in public build: ' + file
      )
      const bytes = readFileSync(path)
      checkScript(entry.name, file, bytes)
      if (
        expectedId &&
        /\.m?js$/i.test(entry.name) &&
        bytes.includes('V_APP_ID')
      ) {
        for (const match of bytes.toString('utf8').matchAll(appIdPattern))
          ids.add(match[2])
      }
      if (file === '_shell.html')
        assert(bytes.length, 'Empty prerendered web shell')
      const raw = hash(bytes)
      const normalized = file.endsWith('.html')
        ? hash(
            Buffer.from(
              bytes
                .toString('latin1')
                .replace(routeTime, (match, prefix) =>
                  prefix.includes('\0') ? prefix + '<time>' : match
                ),
              'latin1'
            )
          )
        : raw
      files.push({ file, raw, normalized })
    }
  }
  visit(root)
  if (expectedId)
    assert(
      ids.size === 1 && ids.has(expectedId),
      'Expected only the production app identity ' + expectedId + ' in ' + root
    )
  files.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  assert(
    files.some(({ file }) => file === '_shell.html'),
    'Missing prerendered web shell'
  )
  const digest = field =>
    hash(JSON.stringify(files.map(item => [item.file, item[field]])))
  return { files, raw: digest('raw'), normalized: digest('normalized') }
}

export const webIdentity = file => {
  // vx-bot/NOTE: Native comparison jobs import this module without frontend dependencies.
  const { parse } = createRequire(import.meta.url)('yaml')
  assert(lstatSync(file).isFile(), 'Expected an app manifest at ' + file)
  const id = parse(readFileSync(file, 'utf8'))?.core?.id
  assert(
    typeof id === 'string' && /^[a-zA-Z0-9._-]+$/.test(id),
    'Invalid core.id in ' + file
  )
  return id
}

const inspect = (dir, expectedId) => {
  const result = webPayload(dir, expectedId)
  console.log(
    dir,
    result.files.length,
    'files',
    'raw',
    result.raw,
    'normalized',
    result.normalized
  )
  return result
}

const projects = () =>
  execFileSync('git', ['ls-files', '-z', 'apps*/**/project.json'], {
    encoding: 'utf8'
  })
    .split('\0')
    .filter(Boolean)

export const checkWorkspace = (configs = projects()) => {
  const web = configs.filter(file =>
    JSON.parse(readFileSync(file, 'utf8')).targets?.build?.outputs?.includes(
      '{projectRoot}/.output'
    )
  )
  assert(web.length, 'No web build targets found')
  for (const file of web) {
    const root = dirname(file)
    inspect(
      join(root, '.output/public'),
      webIdentity(join(root, 'vx.app.yaml'))
    )
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (!args.length) checkWorkspace()
  else {
    assert(args.length === 2, 'Expected two public directories to compare')
    const [a, b] = args.map(dir => inspect(dir))
    assert.equal(
      a.normalized,
      b.normalized,
      'Public builds differ beyond route timestamps'
    )
    console.log(
      a.raw === b.raw
        ? 'Byte-identical payloads'
        : 'Only prerendered route times differ'
    )
  }
}
