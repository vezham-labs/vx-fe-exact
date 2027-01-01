#!/bin/bash
set -euo pipefail
export VX_STABLE_COHORT=1
# Bash 3.2 can continue after a failed compound test even with errexit.
reject() { echo "Xcode Cloud check failed: $1" >&2; exit 1; }
[[ "$CI_XCODE_CLOUD" == TRUE && "$CI_XCODEBUILD_ACTION" == build && "$CI_XCODEBUILD_EXIT_CODE" == 0 ]] || reject "CI_XCODE_CLOUD"
cd "$CI_PRIMARY_REPOSITORY_PATH"
work=vx/tools/native/xcode-cloud/.pilot
if [[ "${VX_XCODE_NATIVE_GO:-}" == 1 ]]; then
  archive="$CI_DERIVED_DATA_PATH/Build/Products/Release/NativeGo.zip"
  [[ -s "$archive" ]] || reject "missing Native Go output"
  cmp "$work/export/NativeGo.zip" "$archive"
  echo "VX_GO_OUTPUT $(shasum -a 256 < "$archive" | cut -d' ' -f1)"
elif [[ "${VX_XCODE_RECOVERY:-}" == 1 ]]; then
  archive="$CI_DERIVED_DATA_PATH/Build/Products/Release/NativeRecovery.zip"
  [[ -s "$archive" ]] || reject "missing native recovery kit"
  cmp "$work/export/NativeRecovery.zip" "$archive"
  echo "VX_RECOVERY_OUTPUT $(shasum -a 256 < "$archive" | cut -d' ' -f1)"
else
  "$work/node-v24.19.0-darwin-arm64/bin/node" vx/tools/release/xcode-cloud.mjs emit
fi
