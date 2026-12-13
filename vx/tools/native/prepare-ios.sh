#!/bin/bash
set -euo pipefail

test "$(git -C "$EXACT" rev-parse HEAD)" = "$EXACT_REF"
test "$(uname -m)" = arm64
xcodebuild -version
df -h "$GITHUB_WORKSPACE"
free_kb=$(df -k "$GITHUB_WORKSPACE" | awk 'END {print $4}')
if (( free_kb < 20000000 )); then
  echo "::warning::Exact estimates 20 GB for a cold build. Available space is $free_kb KiB."
fi

target=aarch64-apple-ios-sim
flags=(--check --platform ios)
if [[ "$1" == device ]]; then
  target=aarch64-apple-ios
  flags+=(--device)
elif [[ "$1" != simulator ]]; then
  exit 2
fi

cd "$EXACT"
bun install --frozen-lockfile
pin=$(bun -e 'console.log(Bun.TOML.parse(await Bun.file("rust-toolchain.toml").text()).toolchain.channel)')
rustup toolchain install "$pin" --profile minimal --target "$target"
cargo +"$pin" run --locked --manifest-path vendor/ibex/crates/hermes-lean-sys-installer/Cargo.toml -- --target "$target"
cargo +"$pin" fetch --locked --manifest-path Cargo.toml
bun scripts/exact.mjs setup "${flags[@]}"
df -h "$GITHUB_WORKSPACE"
