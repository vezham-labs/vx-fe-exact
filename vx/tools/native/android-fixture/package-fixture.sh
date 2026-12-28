#!/usr/bin/env bash
set -Eeuo pipefail
trap 'echo "Android fixture failed at line $LINENO" >&2' ERR
# Use only Exact's per-job emulator key. The application remains non-debuggable.
test "${GITHUB_ACTIONS:-}" = true
test "$GITHUB_REPOSITORY" = vezham-labs/vx-fe-exact
test "$GITHUB_REF" = refs/heads/timeline
test "$GITHUB_EVENT_NAME" = workflow_dispatch
test "$VX_TARGET" = android
case "$VX_PRODUCT" in
  notes) target=app.vezham.notes.exact3 ;;
  todos) target=app.vezham.todos.exact3.connected ;;
  *) exit 2 ;;
esac
umask 077
source_dir=$(cd "$(dirname "$0")" && pwd)
sdk="$ANDROID_HOME/platforms/android-37.2/android.jar"
key="$EXACT_ROOT/target/android/debug.keystore"
test -f "$key"
out="$RUNNER_TEMP/exact3-kit"
test "$(apkanalyzer manifest application-id "$out/emulator.apk")" = "$target"
work=$(mktemp -d "$RUNNER_TEMP/fixture.XXXXXXXX")
cd "$work"
mkdir classes dex test
javac --release 8 -cp "$sdk" -d classes "$source_dir/FixtureFiles.java" "$source_dir/PilotTest.java"
javac --release 8 -cp classes -d test "$source_dir/FixtureTest.java"
node --input-type=module -e 'import {DatabaseSync} from "node:sqlite"; const db = new DatabaseSync("sample.sqlite"); db.exec("CREATE TABLE notes(title TEXT) STRICT"); db.close()'
java -cp classes:test app.vezham.lab.FixtureTest "$work" "$work/sample.sqlite"
d8 --min-api 31 --lib "$sdk" --output dex classes/app/vezham/lab/*.class
cat >AndroidManifest.xml <<EOF
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="$target.fixture">
  <uses-sdk android:minSdkVersion="31" android:targetSdkVersion="36"/>
  <application android:testOnly="true" android:allowBackup="false"/>
  <instrumentation android:name="app.vezham.lab.PilotTest" android:targetPackage="$target"/>
</manifest>
EOF
aapt2 link --manifest AndroidManifest.xml -I "$sdk" -o unsigned.apk
zip -q -j unsigned.apk dex/classes.dex
zipalign -f 4 unsigned.apk aligned.apk
apksigner sign --v1-signing-enabled false --v4-signing-enabled false --ks "$key" \
  --ks-pass pass:android --ks-key-alias exact --key-pass pass:android --out fixture.apk aligned.apk
cert_digest() {
  apksigner verify --verbose --print-certs "$1" | node "$source_dir/signer.mjs"
}
signer=$(cert_digest fixture.apk)
[[ "$signer" =~ ^[a-f0-9]{64}$ ]]
test "$signer" = "$(cert_digest "$out/emulator.apk")"
test "$(apkanalyzer manifest application-id fixture.apk)" = "$target.fixture"
apkanalyzer manifest print fixture.apk > compiled.xml
grep -Fq 'android:testOnly="true"' compiled.xml
grep -Fq "android:targetPackage=\"$target\"" compiled.xml
test ! -e "$out/fixture.apk"
mv fixture.apk "$out/fixture.apk"
