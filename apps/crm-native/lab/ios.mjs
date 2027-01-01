import { iosInteraction } from '../../../vx/tools/native-kit/testing/interaction-ios.mjs'

export const exercise = iosInteraction('crm', 'VX_CRM ', [
  ['testDirectory', 'directory', 0],
  ['testConflict', 'conflict', 130],
  ['testResolve', 'resolved', 180],
  ['testReturn', 'returned', 0]
])
