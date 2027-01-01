import { iosInteraction } from '../../../vx/tools/native-kit/testing/interaction-ios.mjs'

export const exercise = iosInteraction('playground', 'VX_PLAYGROUND ', [
  ['testEditor', 'editor', 0],
  ['testDirectory', 'people', 130],
  ['testFeedback', 'feedback', 180],
  ['testReturn', 'returned', 0]
])
