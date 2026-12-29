import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const digest = bytes => createHash('sha256').update(bytes).digest()

// vx-bot/NOTE: The resident engine reads node locations from XST v1. Use
// the pinned compiler's --map offsets and public names, never the absolute
// build paths. These previews do not implement inspector selection or writes.
export const iosSites = (dir, files, plan, map) => {
  const hash = digest(plan)
  assert.equal(map.digest, hash.toString('hex'))
  assert(map.nodes.length > 0 && map.nodes.length <= 512)
  const sources = new Map()
  for (const { file, home, sha256 } of map.sources) {
    assert(/^[a-zA-Z0-9_-]+\.contract$/.test(home))
    assert(Object.hasOwn(files, home))
    assert.equal(file, join(dir, home))
    assert(!sources.has(file))
    const bytes = Buffer.from(files[home])
    assert.equal(sha256, digest(bytes).toString('hex'))
    const starts = [0]
    for (const [i, byte] of bytes.entries()) {
      if (byte === 10) starts.push(i + 1)
    }
    const offset = (line, column) => {
      assert(Number.isInteger(line) && line > 0 && line <= starts.length)
      assert(Number.isInteger(column) && column > 0)
      const index = starts[line - 1] + column - 1
      assert(index <= (starts[line] ?? bytes.length))
      return index
    }
    sources.set(file, { path: Buffer.from(home), offset })
  }
  const entries = [Buffer.from('XST\x01'), hash]
  for (const [id, node] of map.nodes.entries()) {
    assert(sources.has(node.file))
    const { path, offset } = sources.get(node.file)
    const start = offset(node.line, node.col)
    const end = offset(node.end_line, node.extent_col)
    assert(end >= start)
    const header = Buffer.alloc(13)
    header.writeBigUInt64LE(BigInt(id), 1)
    header.writeUInt32LE(path.length, 9)
    const range = Buffer.alloc(24)
    const fields = [
      start,
      end,
      node.line,
      node.col,
      node.end_line,
      node.extent_col
    ]
    for (const [i, value] of fields.entries()) range.writeUInt32LE(value, i * 4)
    entries.push(header, path, range)
  }
  const table = Buffer.concat(entries)
  assert(table.length + 32 <= 32768)
  return Buffer.concat([table, digest(table)])
}
