#!/bin/bash
set -euo pipefail
umask 077
revision="$1"
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
test "$(uname -m)" = arm64
root="$HOME/.local/share/vezham"
tools="$VXTOOLS/tools/ts-tools"
sdk="$root/mac-review/$revision/sdk"
test "$(rustc --version | cut -d' ' -f2)" = 1.100.1
test "$("$tools/bin/esbuild" --version)" = 0.28.2
test "$("$tools/lib/tsc" --version)" = "Version 7.0.2"
if ! test -e "$sdk"; then
  git init -q "$sdk"
fi
cd "$sdk"
if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  git fetch -q --no-tags --depth=1 https://github.com/expo/exact.git "$revision"
  test "$(git rev-parse FETCH_HEAD)" = "$revision"
  git checkout -q --detach FETCH_HEAD
fi
test "$(git rev-parse HEAD)" = "$revision"
test -z "$(git status --porcelain --untracked-files=normal)"
if ! test -x target/debug/exact || ! test -x target/debug/exact-ts-build; then
  rustup target add wasm32-unknown-unknown
  cargo fetch --locked --target aarch64-apple-darwin
  CARGO_PROFILE_DEV_DEBUG=0 nice -n 10 cargo build --locked --offline \
    --config 'profile.dev.package."*".opt-level=0' \
    -p exact-cli --bin exact -p exact-js-ts-build --bin exact-ts-build
fi
mkdir -p ../ts-tools/bin
ln -sfn "$tools/lib" ../ts-tools/lib
ln -sfn "$tools/bin/esbuild" ../ts-tools/bin/esbuild
ln -sfn "$sdk/target/debug/exact-ts-build" ../ts-tools/bin/exact-ts-build
