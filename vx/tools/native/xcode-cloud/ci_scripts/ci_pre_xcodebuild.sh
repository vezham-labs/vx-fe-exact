#!/bin/bash
# One macOS Build action per scheme. Optional unsigned iOS rehearsals stay on the worker.
set -euo pipefail
export VX_STABLE_COHORT=1
# Bash 3.2 can continue after a failed compound test even with errexit.
reject() { echo "Xcode Cloud check failed: $1" >&2; exit 1; }
[[ "$CI_XCODE_CLOUD" == TRUE && "$CI_START_CONDITION" == manual ]] || reject "CI_XCODE_CLOUD"
[[ "$CI_PRODUCT_PLATFORM" == macOS && "$CI_XCODEBUILD_ACTION" == build ]] || reject "CI_PRODUCT_PLATFORM"
# Build-only products have an Xcode Cloud product ID and may lack an App Store bundle ID.
[[ "$CI_PRODUCT" == ConnectedTodos ]] || reject "CI_PRODUCT"
[[ "$CI_PRODUCT_ID" =~ ^[[:xdigit:]]{8}(-[[:xdigit:]]{4}){3}-[[:xdigit:]]{12}$ ]] || reject "CI_PRODUCT_ID"
[[ "$CI_PROJECT_FILE_PATH" == "$CI_PRIMARY_REPOSITORY_PATH/vx/tools/native/xcode-cloud/ConnectedTodos.xcodeproj" ]] || reject "CI_PROJECT_FILE_PATH"
[[ -z "${CI_BUNDLE_ID+x}" || "${CI_BUNDLE_ID:-}" == app.vezham.todos.exact3.connected ]] || reject "CI_BUNDLE_ID"
[[ "$CI_XCODE_SCHEME" == ExactMacFirst || "$CI_XCODE_SCHEME" == ExactMacSecond ]] || reject "CI_XCODE_SCHEME"
[[ "$CI_COMMIT" =~ ^[a-f0-9]{40}$ && "$CI_COMMIT" == "$VX_REVIEWED_COMMIT" ]] || reject "CI_COMMIT"
[[ -z "${VX_XCODE_INCLUDE_IOS+x}" || "${VX_XCODE_INCLUDE_IOS:-}" == 1 ]] || reject "VX_XCODE_INCLUDE_IOS"
[[ -z "${VX_XCODE_RECOVERY+x}" || ( "${VX_XCODE_RECOVERY:-}" == 1 && -z "${VX_XCODE_INCLUDE_IOS+x}" ) ]] || reject "VX_XCODE_RECOVERY"
if [[ -n "${VX_XCODE_NATIVE_GO+x}" ]]; then
  [[ "$VX_XCODE_NATIVE_GO" == 1 && "${CI_BRANCH:-}" == upgrade/exact3-2027-01 ]] || reject "Native Go branch"
  [[ -z "${VX_XCODE_INCLUDE_IOS+x}" && -z "${VX_XCODE_RECOVERY+x}" ]] || reject "Native Go build only"
fi
[[ "${GITHUB_ACTIONS:-}" != true ]] || reject "provider"
[[ "$(uname -sm)" == "Darwin arm64" ]] || reject "Apple silicon host"
if [[ "${VX_XCODE_INCLUDE_IOS:-}" == 1 ]]; then
  xcrun --sdk iphoneos --show-sdk-build-version
fi
cd "$CI_PRIMARY_REPOSITORY_PATH"
[[ "$(git rev-parse HEAD)" == "$CI_COMMIT" && -z "$(git status --porcelain)" ]] || reject "clean reviewed checkout"
root="$PWD"
work="$root/vx/tools/native/xcode-cloud/.pilot"
mkdir -m 700 "$work" "$work/export"
# Xcode's build sandbox grants access to the declared file, not every child of a directory.
if [[ "${VX_XCODE_RECOVERY:-}" != 1 ]]; then
  : > "$work/export/NativeRecovery.zip"
fi
if [[ "${VX_XCODE_NATIVE_GO:-}" != 1 ]]; then
  : > "$work/export/NativeGo.zip"
fi
cd "$work"

fetch() {
  curl --proto '=https' --proto-redir '=https' --retry 3 -fsSL "$1" -o "$2"
  printf '%s  %s\n' "$3" "$2" | shasum -a 256 -c -
}

fetch https://nodejs.org/dist/v24.19.0/node-v24.19.0-darwin-arm64.tar.gz node.tar.gz \
  8294b7aa9b03997481c06babf1e8b270c859358f27da57a11509afe537ac381d
tar -xzf node.tar.gz node-v24.19.0-darwin-arm64/bin/node
fetch https://github.com/oven-sh/bun/releases/download/bun-v1.4.5/bun-darwin-aarch64.zip bun.zip \
  b5d6bc2e13caf14e57c89661e89efd073ff16165b41bfe43882616410609cd10
ditto -x -k bun.zip .
fetch https://static.rust-lang.org/rustup/archive/1.28.2/aarch64-apple-darwin/rustup-init rustup-init \
  20ef5516c31b1ac2290084199ba77dbbcaa1406c45c1d978ca68558ef5964ef5
chmod 700 rustup-init
export CARGO_HOME="$work/cargo" RUSTUP_HOME="$work/rustup"
export PATH="$work/node-v24.19.0-darwin-arm64/bin:$work/bun-darwin-aarch64:$CARGO_HOME/bin:$PATH"
./rustup-init -y --no-modify-path --default-toolchain none
export RUSTUP_TOOLCHAIN=1.100.1 CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS=3 EXACT_FEEDBACK=0
export EXACT3="$work/exact3" EXACT_TS_TOOLS_DIR="$work/exact-tools"
revision=55ff8f57f04f6047f1d2c2ddbf90c2621808eca9
git init -q "$EXACT3"
git -C "$EXACT3" fetch --no-tags --depth=1 https://github.com/expo/exact.git "$revision"
git -C "$EXACT3" checkout -q --detach "$revision"
(
  cd "$EXACT3"
  RUNNER_TEMP="$work" bash "$root/vx/tools/native/prepare-exact3-mac.sh"
  if [[ ( "${VX_XCODE_RECOVERY:-}" == 1 || "${VX_XCODE_NATIVE_GO:-}" == 1 ) && "$CI_XCODE_SCHEME" == ExactMacSecond ]]; then
    xcrun --sdk iphonesimulator --show-sdk-build-version
    rustup target add --toolchain "$RUSTUP_TOOLCHAIN" aarch64-apple-ios-sim
    cargo fetch --locked --target aarch64-apple-ios-sim
    CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --offline --config 'profile.dev.package."*".opt-level=0' -p exact-apple-tool --bin exact-apple-tool
  fi
  if [[ "${VX_XCODE_INCLUDE_IOS:-}" == 1 ]]; then
    rustup target add --toolchain "$RUSTUP_TOOLCHAIN" aarch64-apple-ios
    cargo fetch --locked --target aarch64-apple-ios
  fi
)
cd "$root"
if [[ "${VX_XCODE_NATIVE_GO:-}" == 1 ]]; then
  # vx-bot/NOTE: The simulator overlay changes only the disposable SDK. Verify the clean checkout first.
  VX_MAC_REPORT="$work/todos.json" node vx/tools/release/exact3-mac.mjs todos >"$work/todos.log"
  node apps-internals/native-go/tools/exact3/cloud.mjs
  exit 0
fi
if [[ "${VX_XCODE_RECOVERY:-}" == 1 ]]; then
  VX_MAC_REPORT="$work/todos.json" node vx/tools/release/exact3-mac.mjs todos >"$work/todos.log"
  node vx/tools/release/recovery-worker.mjs
  exit 0
fi
for product in todos notes crm; do
  VX_MAC_REPORT="$work/$product.json" node vx/tools/release/exact3-mac.mjs "$product" >"$work/$product.log"
done
if [[ "${VX_XCODE_INCLUDE_IOS:-}" == 1 ]]; then
  ZERO_AR_DATE=1 node vx/tools/release/ios-archive.mjs xcode-cloud
fi
