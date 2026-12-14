#!/bin/bash
set -euo pipefail
test "$(uname -s)" = Linux
test "$(git -C "$EXACT" rev-parse HEAD)" = "$(node vx/tools/native/android.mjs pin | cut -d= -f2)"
cd "$EXACT"
export JAVA_HOME="${JAVA_HOME_21_X64:?Use the hosted JDK 21}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
bun install --frozen-lockfile
pin=$(bun -e 'console.log(Bun.TOML.parse(await Bun.file("rust-toolchain.toml").text()).toolchain.channel)')
rustup toolchain install "$pin" --profile minimal --target aarch64-linux-android
cargo +"$pin" run --locked --manifest-path vendor/ibex/crates/hermes-lean-sys-installer/Cargo.toml -- --target aarch64-linux-android
cargo +"$pin" fetch --locked --manifest-path Cargo.toml
sdkmanager "platforms;android-37.2" "build-tools;37.0.0" "ndk;27.1.12297006" "platform-tools"
export ANDROID_NDK_HOME="$ANDROID_HOME/ndk/27.1.12297006"
echo "JAVA_HOME=$JAVA_HOME" >> "$GITHUB_ENV"
echo "ANDROID_NDK_HOME=$ANDROID_NDK_HOME" >> "$GITHUB_ENV"
echo "$JAVA_HOME/bin" >> "$GITHUB_PATH"
echo "$ANDROID_HOME/build-tools/37.0.0" >> "$GITHUB_PATH"
bun scripts/exact.mjs setup --check --platform android
df -h "$GITHUB_WORKSPACE"
