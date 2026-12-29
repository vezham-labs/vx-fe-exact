#!/usr/bin/env bash
# Shared by the two Mac builds and the protected Notes recovery job.
set -euo pipefail
if [[ "$(uname -m)" != arm64 ]]; then exit 1; fi
# The CLI bundles Exact’s Markdown reader even for Apple and Android targets.
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --component rust-src --target wasm32-unknown-unknown
bun install --frozen-lockfile --ignore-scripts
tools="$RUNNER_TEMP/exact-tools"
mkdir "$tools"
echo '{}' > "$tools/package.json"
bun add --cwd "$tools" --ignore-scripts --exact @esbuild/darwin-arm64@0.28.2 @typescript/typescript-darwin-arm64@7.0.2
cp -R "$tools/node_modules/@esbuild/darwin-arm64/bin" "$tools/bin"
cp -R "$tools/node_modules/@typescript/typescript-darwin-arm64/lib" "$tools/lib"
if [[ "${CI_XCODE_CLOUD:-}" == TRUE ]]; then
  test "$EXACT_TS_TOOLS_DIR" = "$tools"
else
  echo "EXACT_TS_TOOLS_DIR=$tools" >> "$GITHUB_ENV"
fi
cargo fetch --locked --target aarch64-apple-darwin
RUSTC_BOOTSTRAP=1 cargo fetch --locked --manifest-path "$(rustc --print sysroot)/lib/rustlib/src/rust/library/Cargo.toml"
CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --offline --config 'profile.dev.package."*".opt-level=0' -p exact-cli --bin exact -p exact-js-ts-build --bin exact-ts-build
