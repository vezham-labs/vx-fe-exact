#!/bin/bash
set -euo pipefail
export VX_STABLE_COHORT=1
# Bash 3.2 can continue after a failed compound test even with errexit.
reject() { echo "Xcode Cloud check failed: $1" >&2; exit 1; }
[[ "$CI_XCODE_CLOUD" == TRUE && "$CI_XCODEBUILD_ACTION" == build && "$CI_XCODEBUILD_EXIT_CODE" == 0 ]] || reject "CI_XCODE_CLOUD"
cd "$CI_PRIMARY_REPOSITORY_PATH"
work=vx/tools/native/xcode-cloud/.pilot
"$work/node-v24.19.0-darwin-arm64/bin/node" vx/tools/release/xcode-cloud.mjs emit
