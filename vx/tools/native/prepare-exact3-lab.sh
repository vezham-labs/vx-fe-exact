#!/bin/bash
set -euo pipefail

# Used by manually dispatched lab and comparison workflows. Keep both checkouts independent.
test "${GITHUB_ACTIONS:-}" = true
test "$GITHUB_EVENT_NAME" = workflow_dispatch
if [[ "$GITHUB_REPOSITORY" == vezham-labs/vx-native-builds ]]; then
  test "$GITHUB_REF" = refs/heads/main
  test "$VX_REPO_VISIBILITY" = private
  test "$VX_TARGET" = android
  test "$RUNNER_ENVIRONMENT" = github-hosted
else
  test "$GITHUB_REF" = refs/heads/timeline
  test "$GITHUB_WORKFLOW_SHA" = "$VX_COMMIT"
  if [[ "$VX_TARGET" == android ]]; then
    case "$GITHUB_WORKFLOW_REF" in
      "$GITHUB_REPOSITORY/.github/workflows/exact3-native-go.yml@$GITHUB_REF" | \
      "$GITHUB_REPOSITORY/.github/workflows/exact3-android-compare.yml@$GITHUB_REF" | \
      "$GITHUB_REPOSITORY/.github/workflows/exact3-mobile-lab.yml@$GITHUB_REF" | \
      "$GITHUB_REPOSITORY/.github/workflows/exact3-products.yml@$GITHUB_REF") ;;
      *) exit 1 ;;
    esac
  fi
  test "$GITHUB_REPOSITORY" = vezham-labs/vx-fe-exact
  test "$GITHUB_SHA" = "$VX_COMMIT"
fi
test "$(git rev-parse HEAD)" = "$VX_COMMIT"

case "$VX_TARGET" in
  ios|ios-device)
    # Select host tools independently of the arm64 deployment target.
    case "${VX_IOS_HOST_ARCH:-arm64}:$(uname -sm)" in
      "arm64:Darwin arm64") platform=darwin-arm64 ;;
      "x64:Darwin x86_64") platform=darwin-x64 ;;
      *) echo "Unexpected iOS compiler host" >&2; exit 1 ;;
    esac
    if [[ "$VX_TARGET" == ios-device ]]; then
      test "$RUNNER_ENVIRONMENT" = github-hosted
      target=aarch64-apple-ios
      extra=()
      xcrun --sdk iphoneos --show-sdk-version
    else
      target=aarch64-apple-ios-sim
      extra=(-p exact-apple-tool --bin exact-apple-tool)
      xcrun --sdk iphonesimulator --show-sdk-version
    fi
    ;;
  web)
    test "$(uname -sm)" = 'Linux x86_64'
    platform=linux-x64
    target=x86_64-unknown-linux-gnu
    extra=()
    ;;
  android)
    test "$(uname -sm)" = 'Linux x86_64'
    platform=linux-x64
    target=aarch64-linux-android
    extra=()
    export JAVA_HOME="${JAVA_HOME_21_X64:?Use the hosted JDK 21}"
    export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
    sdkmanager "platforms;android-37.2" "build-tools;37.0.0" "ndk;27.1.12297006"

    # The pinned builder selects the newest local tools. Show it only the selected versions.
    sdk="$RUNNER_TEMP/lab-sdk"
    mkdir -p "$sdk"/{platforms,build-tools,ndk}
    for entry in platforms/android-37.2 build-tools/37.0.0 ndk/27.1.12297006 cmdline-tools platform-tools; do
      test -d "$ANDROID_HOME/$entry"
      ln -s "$ANDROID_HOME/$entry" "$sdk/$entry"
    done
    export VX_EXACT3_LIBS="$RUNNER_TEMP/lab-deps"
    node vx/tools/native-kit/exact3-android-libs.mjs --builder
    launcher="$RUNNER_TEMP/lab-kotlinc"
    cat > "$launcher" <<'KOTLIN'
#!/bin/bash
set -euo pipefail
if [[ "${1:-}" == -J-Xmx1G ]]; then shift; fi
exec "$JAVA_HOME/bin/java" -Xmx1536m -cp "$VX_EXACT3_LIBS/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler "$@"
KOTLIN
    chmod 700 "$launcher"
    "$launcher" -version -no-stdlib -no-reflect
    stdlib="$VX_EXACT3_LIBS/kotlin-stdlib-2.2.21.jar"
    test -f "$stdlib"
    {
      echo "JAVA_HOME=$JAVA_HOME"
      echo "KOTLINC=$launcher"
      echo "KOTLIN_STDLIB=$stdlib"
      echo "VX_EXACT3_LIBS=$VX_EXACT3_LIBS"
      echo "ANDROID_HOME=$sdk"
      echo "ANDROID_SDK_ROOT=$sdk"
      echo "ANDROID_NDK_HOME=$sdk/ndk/27.1.12297006"
    } >> "$GITHUB_ENV"
    {
      echo "$JAVA_HOME/bin"
      echo "$sdk/cmdline-tools/latest/bin"
      echo "$sdk/build-tools/37.0.0"
    } >> "$GITHUB_PATH"
    ;;
  *) exit 2 ;;
esac

cd "$EXACT3"
# The CLI bundles Exact’s Markdown reader even for Apple and Android targets.
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --component rust-src --target "wasm32-unknown-unknown,$target"
bun install --frozen-lockfile --ignore-scripts
tools="$RUNNER_TEMP/exact-tools"
mkdir "$tools"
echo '{}' > "$tools/package.json"
bun add --cwd "$tools" --ignore-scripts --exact "@esbuild/$platform@0.28.2" "@typescript/typescript-$platform@7.0.2"
cp -R "$tools/node_modules/@esbuild/$platform/bin" "$tools/bin"
cp -R "$tools/node_modules/@typescript/typescript-$platform/lib" "$tools/lib"
echo "EXACT_TS_TOOLS_DIR=$tools" >> "$GITHUB_ENV"
host=$(rustc -vV | awk '/^host:/ {print $2}')
cargo fetch --locked --target "$host" --target "$target"
RUSTC_BOOTSTRAP=1 cargo fetch --locked --manifest-path "$(rustc --print sysroot)/lib/rustlib/src/rust/library/Cargo.toml"
CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --offline --config 'profile.dev.package."*".opt-level=0' \
  -p exact-cli --bin exact -p exact-js-ts-build --bin exact-ts-build ${extra[@]+"${extra[@]}"}
git diff --exit-code -- Cargo.lock bun.lock
