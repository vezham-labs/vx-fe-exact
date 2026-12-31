#!/bin/bash
# Vezham lab only. Never register the mini as a public CI worker.
set -euo pipefail
umask 077
export COPYFILE_DISABLE=1
G=apps-internals/native-go/tools/exact3
W=vx/tools/native
K=vx/tools/native-kit
if [[ "${1:-}" = export ]]; then
  # Export only committed sources. All outputs stay outside the worktree.
  out=${2:?Choose an unused private output directory}
  mkdir -m 700 "$out"
  git archive --format=tar -o "$out/frontend.tar" HEAD -- \
    "$G"/{ios-private,ios-build,ios-overlay,ios-mini,ios-sites}.mjs \
    "$G"/{vx-ios.rs,IosPreview.swift,IosChecks.swift.template,notes.ts.template} \
    "$K"/testing/{ios-artifact,ios-probe,android-probe}.mjs \
    "$G"/{mobile,mobile-recovery,registered-check,source}.mjs \
    apps-internals/native-go/tools/lab/link.mjs "$K"/testing/jobs.mjs "$K"/testing/duo/{duo.mjs,LICENSE} \
    "$W"/ios-draft "$K"/{exact3.mjs,exact3-runtime.mjs,exact3-payload.mjs} \
    apps/todos-native/exact3/{app.contract,app.ts} \
    apps/notes-native/exact3/{app.contract,preview.macos.contract} \
    packages/vx/products/{todos,notes}/src/index.ts packages/vx/native/exact3/{index,controls}.contract
  revision=$(git get-tar-commit-id < "$out/frontend.tar")
  cp "$W/private-native-go-ios.sh" "$out/"
  git show "$revision:$K/testing/duo/hinge_helper.m" > "$out/hinge_helper.m"
  git show "$revision:$K/testing/duo/LICENSE" > "$out/hinge-LICENSE"
  cd "$out"
  echo '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec  hinge_helper.m' | shasum -a 256 -c -
  echo "VX_PRIVATE_IOS_COMMIT=$revision"
  shasum -a 256 frontend.tar private-native-go-ios.sh
  exit
fi

# Bash 3.2 does not reliably stop on a failed compound test under set -e.
reject() { echo "Private simulator build refused ($1)" >&2; exit 1; }
[[ "${1:-}" = build && -z "${GITHUB_ACTIONS:-}${CI_XCODE_CLOUD:-}" ]] || reject mode
[[ "${LAB:-}" =~ ^/private/tmp/vezham27\.[a-zA-Z0-9]+$ ]] || reject workspace
[[ "$(uname -sm)" = 'Darwin arm64' ]] || reject host
[[ "$(xcrun --sdk iphonesimulator --show-sdk-version)" = 27.* ]] || reject SDK
cd "$LAB"
[[ "$(pwd -P)" = "$LAB" && "$(stat -f '%u:%Lp' .)" = "$(id -u):700" ]] || reject ownership
[[ ! -e exact3-kit && ! -e frontend ]] || reject output
test "$(git get-tar-commit-id < frontend.tar)" = "${VX_PRIVATE_IOS_COMMIT:?}"
[[ "${VX_PRIVATE_IOS_INPUT:?}" =~ ^[a-f0-9]{64}$ ]] || reject digest
echo "${VX_PRIVATE_IOS_INPUT:?}  frontend.tar" | shasum -a 256 -c -
echo '7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec  hinge_helper.m' | shasum -a 256 -c -
idle() {
  local devices processes
  devices=$(xcrun simctl list devices booted)
  processes=$(ps -Ac)
  [[ "$devices" != *"(Booted)"* && "$processes" != *"qemu-system"* ]] || {
    echo "Wait for the shared simulator lab to be idle" >&2
    exit 1
  }
}
idle
export CARGO_HOME="$LAB/cargo" RUSTUP_HOME="$LAB/rustup" BUN_INSTALL="$LAB/bun-home" BUN_INSTALL_CACHE_DIR="$LAB/bun-cache"
export PATH="$LAB/bun-darwin-aarch64:$CARGO_HOME/bin:$PATH"
export RUSTUP_TOOLCHAIN=1.100.1 CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS=3 EXACT_FEEDBACK=0 EXACT3="$LAB/exact3" EXACT_TS_TOOLS_DIR="$LAB/exact-tools" CARGO_PROFILE_DEV_DEBUG=0
revision=c4ad19469dad4a860ec2389223e894a86c683187
fetch() {
  if [[ ! -f $2 ]]; then
    curl --proto '=https' --proto-redir '=https' --retry 3 -fsSL "$1" -o "$2.part"
    mv "$2.part" "$2"
  fi
  printf '%s  %s\n' "$3" "$2" | shasum -a 256 -c -
}
fetch https://static.rust-lang.org/rustup/archive/1.28.2/aarch64-apple-darwin/rustup-init rustup-init 20ef5516c31b1ac2290084199ba77dbbcaa1406c45c1d978ca68558ef5964ef5
if ! test -e "$CARGO_HOME/bin/rustup"; then
  chmod 700 rustup-init
  ./rustup-init -y --no-modify-path --default-toolchain none
fi
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --component rust-src --target wasm32-unknown-unknown,aarch64-apple-ios-sim --no-self-update
fetch https://github.com/oven-sh/bun/releases/download/bun-v1.4.5/bun-darwin-aarch64.zip bun.zip b5d6bc2e13caf14e57c89661e89efd073ff16165b41bfe43882616410609cd10
test -e bun-darwin-aarch64/bun || ditto -x -k bun.zip .
if ! test -e "$EXACT3/Cargo.lock"; then
  git init -q "$EXACT3"
  git -C "$EXACT3" fetch --no-tags --depth=1 https://github.com/expo/exact.git "$revision"
  git -C "$EXACT3" checkout -q --detach "$revision"
fi
cd "$EXACT3"
test "$(git rev-parse HEAD)" = "$revision"
bun install --frozen-lockfile --ignore-scripts
tools="$EXACT_TS_TOOLS_DIR"
if ! test -d "$tools/lib"; then
  mkdir -p "$tools"
  echo '{}' > "$tools/package.json"
  bun add --cwd "$tools" --ignore-scripts --exact @esbuild/darwin-arm64@0.28.2 @typescript/typescript-darwin-arm64@7.0.2
  cp -R "$tools/node_modules/@esbuild/darwin-arm64/bin" "$tools/bin"
  cp -R "$tools/node_modules/@typescript/typescript-darwin-arm64/lib" "$tools/lib"
fi
cargo fetch --locked --target aarch64-apple-darwin --target aarch64-apple-ios-sim
RUSTC_BOOTSTRAP=1 cargo fetch --locked --manifest-path "$(rustc --print sysroot)/lib/rustlib/src/rust/library/Cargo.toml"
cargo build --locked --offline --config 'profile.dev.package."*".opt-level=0' -p exact-cli --bin exact -p exact-js-ts-build --bin exact-ts-build -p exact-apple-tool --bin exact-apple-tool
git diff --exit-code -- Cargo.lock bun.lock

cd "$LAB"
idle
mkdir frontend
tar -xf frontend.tar -C frontend
umask 022
node "frontend/$G/ios-private.mjs"
cp hinge_helper.m frontend/vx/tools/native-kit/testing/duo/
