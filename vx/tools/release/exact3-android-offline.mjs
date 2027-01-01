import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { hash } from '../native-kit/exact3-payload.mjs'

// vx-bot/NOTE: Both Exact inputs are pinned. Keep the original checkout, APK signing
// and verification untouched. Only the CRM release worker uses this temporary script.
const builder =
  'ed418647f0a8b456aee6c938ff7f4196f69dc562e0de8240dfefe37aa7a90a43'
const packager =
  '2b9310c03dbc6054a821e0efaf68dc96a5cb8101dc09692ed595ccedc624c525'
export const offlineDigest =
  '3878dff4c86d0bb6baa4eaac56c4f78f1ae7000c0be8d70c62dc1336bcc6aeb7'

const policy = `if package != "app.vezham.crm" or cleartext != "0":
    sys.exit("Offline packaging requires registered CRM and no cleartext")
from xml.etree import ElementTree as ET
permissions = ["INTERNET", "ACCESS_NETWORK_STATE"]
for name in permissions:
    grant = f'<uses-permission android:name="android.permission.{name}" />'
    if xml.count(grant) != 1:
        sys.exit("Unexpected Exact network manifest")
    xml = xml.replace(grant, "")
if any(node.tag.startswith("uses-permission") for node in ET.fromstring(xml)):
    sys.exit("Unexpected CRM permission")`

export const offlineBuilder = exact => {
  const read = (file, sha) => {
    const text = readFileSync(join(exact, 'android/hybrid', file), 'utf8')
    assert.equal(hash(text), sha, 'Review the pinned Exact Android builder')
    return text
  }
  const xml = read('package-apk.sh', packager).replace(
    'Path(output).write_text(',
    () => policy + '\nPath(output).write_text('
  )
  const script = read('build.sh', builder)
    .replace(/^root=\$\(CDPATH=.*$/m, 'root=$(pwd -P)')
    .replace('. "$root/android/hybrid/package-apk.sh"', () => xml)
  assert.equal(hash(script), offlineDigest, 'Review the offline CRM packager')
  return script
}
