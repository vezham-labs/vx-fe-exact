import { verifyConnected } from '../../../vx/tools/native/connected-check.mjs'
import {
  buildMac,
  macSession
} from '../../../vx/tools/native/connected-mac.mjs'

await verifyConnected({
  product: 'reminders',
  binary: process.env.TODO_API_BIN,
  prepare: buildMac,
  launch: macSession
})
