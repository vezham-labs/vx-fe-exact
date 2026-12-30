#!/bin/bash
set -euo pipefail
umask 077

[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == refs/heads/timeline ]]
[[ "${IOS_TESTFLIGHT_ENABLED:-}" == true ]] || { echo 'Enable the reviewed TestFlight environment first.' >&2; exit 1; }
cd "apps/$VX_PROJECT"
[[ "$(plutil -extract app.id raw app.json)" == "${APPLE_BUNDLE_ID:?}" ]] || { echo 'Check the provisioned bundle ID.' >&2; exit 1; }
[[ "${ASC_KEY_ID:?}" =~ ^[A-Za-z0-9]+$ && "${ASC_ISSUER_ID:?}" =~ ^[A-Fa-f0-9-]+$ ]]
export EXACT_VERSION="${IOS_VERSION:?}"
export EXACT_BUILD_NUMBER="$GITHUB_RUN_NUMBER.$GITHUB_RUN_ATTEMPT"
dir=$(mktemp -d "$RUNNER_TEMP/vx-ios.XXXXXXXX")
keychain="$dir/signing.keychain-db"
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -rf "$dir"
}
trap cleanup EXIT
export EXACT_PROFILE="$dir/distribution.mobileprovision"
printf '%s' "${IOS_PROFILE_BASE64:?}" | base64 -D > "$EXACT_PROFILE"
printf '%s' "${IOS_P12_BASE64:?}" | base64 -D > "$dir/distribution.p12"
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$dir/distribution.p12" -k "$keychain" -P "${IOS_P12_PASSWORD:?}" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain"
identity=$(security find-identity -v -p codesigning "$keychain" | awk '/Apple Distribution:/ {print $2}')
[[ "$identity" =~ ^[0-9A-F]{40}$ ]] || { echo 'Expected one Apple Distribution identity.' >&2; exit 1; }
export EXACT_IDENTITY="$identity"
unset IOS_P12_PASSWORD IOS_P12_BASE64 IOS_PROFILE_BASE64
export API_PRIVATE_KEYS_DIR="$dir"
printf '%s' "${ASC_KEY_P8_BASE64:?}" | base64 -D > "$dir/AuthKey_$ASC_KEY_ID.p8"
unset ASC_KEY_P8_BASE64

./exact2.mjs ios --device --archive "$dir/build.ipa" --json > "$dir/artifact.json"
shasum -a 256 "$dir/build.ipa"
auth=(--api-key "$ASC_KEY_ID" --api-issuer "$ASC_ISSUER_ID")
xcrun altool --validate-app "$dir/build.ipa" "${auth[@]}"
xcrun altool --upload-package "$dir/build.ipa" "${auth[@]}"
echo "Submitted $VX_PROJECT $EXACT_VERSION ($EXACT_BUILD_NUMBER) to App Store Connect." >> "$GITHUB_STEP_SUMMARY"
