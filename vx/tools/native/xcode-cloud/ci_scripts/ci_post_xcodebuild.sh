#!/bin/bash
set -euo pipefail
[[ "$CI_XCODE_CLOUD" == TRUE && "$CI_XCODEBUILD_ACTION" == build && "$CI_XCODEBUILD_EXIT_CODE" == 0 ]]
cd "$CI_PRIMARY_REPOSITORY_PATH"
work=vx/tools/native/xcode-cloud/.pilot
"$work/node-v24.19.0-darwin-arm64/bin/node" vx/tools/release/xcode-cloud.mjs emit
