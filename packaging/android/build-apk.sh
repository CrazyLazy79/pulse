#!/usr/bin/env bash
# Builds a signed, standalone Pulse APK from a fresh news snapshot.
#
# Requirements: Android SDK (platform 36 + build-tools 36), Java 21, Node 18+, zip.
# The resulting app is an offline snapshot. Live feeds stay in the desktop app.
# The snapshot comes from scripts/fetch-snapshot.mjs, which starts its own copy of
# Pulse, so no server needs to be running first.

set -euo pipefail

DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd -- "$DIR/../.." && pwd -P)"
BUILD="$ROOT/build/android"
DIST="$ROOT/dist"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
PLATFORM="$SDK/platforms/android-36/android.jar"
TOOLS="$SDK/build-tools/36.0.0"
MIN_SDK=24
TARGET_SDK=34

[ -f "$PLATFORM" ] || { echo "Missing Android platform: $PLATFORM" >&2; exit 1; }
for file in "$TOOLS/aapt2" "$TOOLS/d8" "$TOOLS/apksigner" "$TOOLS/zipalign"; do
  [ -x "$file" ] || { echo "Missing Android tool: $file" >&2; exit 1; }
done

rm -rf "$BUILD"
mkdir -p "$BUILD/assets" "$BUILD/classes" "$BUILD/dex" "$DIST"

echo "Copying Pulse web files…"
cp -a "$ROOT/public/." "$BUILD/assets/"

# The page shows its own version, so write it down where it can read it.
echo "Writing the app version…"
VERSION_NAME="$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' "$DIR/AndroidManifest.xml" | head -1)"
VERSION_CODE="$(sed -n 's/.*android:versionCode="\([^"]*\)".*/\1/p' "$DIR/AndroidManifest.xml" | head -1)"
[ -n "$VERSION_NAME" ] || { echo "No versionName in AndroidManifest.xml" >&2; exit 1; }
printf '{"name":"Pulse","version":"%s","code":"%s"}\n' "$VERSION_NAME" "$VERSION_CODE" \
  > "$BUILD/assets/app-version.json"

echo "Taking the news snapshot…"
node "$ROOT/scripts/fetch-snapshot.mjs" "$BUILD/assets/pulse-news.json"

echo "Compiling resources…"
"$TOOLS/aapt2" compile --dir "$DIR/res" -o "$BUILD/resources.zip"
"$TOOLS/aapt2" link \
  -o "$BUILD/app.unsigned.apk" \
  -I "$PLATFORM" \
  --manifest "$DIR/AndroidManifest.xml" \
  -A "$BUILD/assets" \
  --min-sdk-version "$MIN_SDK" \
  --target-sdk-version "$TARGET_SDK" \
  "$BUILD/resources.zip"

echo "Compiling Java…"
javac -source 17 -target 17 \
  -classpath "$PLATFORM" \
  -d "$BUILD/classes" \
  "$DIR/src/news/pulse/app/MainActivity.java" \
  "$DIR/src/news/pulse/app/LocalServer.java"

echo "Making classes.dex…"
mapfile -t CLASSES < <(find "$BUILD/classes" -name '*.class' -print)
"$TOOLS/d8" --lib "$PLATFORM" --min-api "$MIN_SDK" --output "$BUILD/dex" "${CLASSES[@]}"
(cd "$BUILD/dex" && zip -q "$BUILD/app.unsigned.apk" classes.dex)

echo "Aligning and signing…"
"$TOOLS/zipalign" -f 4 "$BUILD/app.unsigned.apk" "$BUILD/app.aligned.apk"

# The release key. A new APK installs over an old one only when both carry the
# same key, so do not generate a key here and do not replace this one.
# Where the key is, and how to back it up: packaging/README.md.
KEY_DIR="${PULSE_KEY_DIR:-$HOME/.local/share/pulse/keys}"
KEY_PROPS="${PULSE_KEY_PROPERTIES:-$KEY_DIR/keystore.properties}"
if [ ! -f "$KEY_PROPS" ]; then
  echo "Missing the key file: $KEY_PROPS" >&2
  echo "Restore it from your backup, or set PULSE_KEY_PROPERTIES to it." >&2
  exit 1
fi
read_prop() { sed -n "s/^$1=//p" "$KEY_PROPS" | head -1; }
KEYSTORE="${PULSE_KEYSTORE:-$(read_prop storeFile)}"
KEYSTORE_PASS="${PULSE_KEYSTORE_PASS:-$(read_prop storePassword)}"
KEY_ALIAS="${PULSE_KEY_ALIAS:-$(read_prop keyAlias)}"
KEY_PASS="${PULSE_KEY_PASS:-$(read_prop keyPassword)}"
[ -f "$KEYSTORE" ] || { echo "Missing the key: $KEYSTORE" >&2; exit 1; }

"$TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEYSTORE_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --min-sdk-version "$MIN_SDK" \
  --out "$DIST/Pulse.apk" \
  "$BUILD/app.aligned.apk"

echo "Built $DIST/Pulse.apk"
ls -lh "$DIST/Pulse.apk"
"$TOOLS/apksigner" verify --print-certs "$DIST/Pulse.apk" | grep -E "SHA-256" | head -1
