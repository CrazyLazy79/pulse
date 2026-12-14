#!/usr/bin/env bash
# Builds a signed, standalone Pulse APK from the current live snapshot.
#
# Requirements: Android SDK (platform 36 + build-tools 36), Java 21, Node 18+, zip.
# The resulting app is an offline snapshot. Live feeds stay in the desktop app.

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
SNAPSHOT_URL="http://127.0.0.1:5173/api/news"

[ -f "$PLATFORM" ] || { echo "Missing Android platform: $PLATFORM" >&2; exit 1; }
for file in "$TOOLS/aapt2" "$TOOLS/d8" "$TOOLS/apksigner" "$TOOLS/zipalign"; do
  [ -x "$file" ] || { echo "Missing Android tool: $file" >&2; exit 1; }
done

rm -rf "$BUILD"
mkdir -p "$BUILD/assets" "$BUILD/classes" "$BUILD/dex" "$DIST"

echo "Copying Pulse web files…"
cp -a "$ROOT/public/." "$BUILD/assets/"

echo "Taking the news snapshot…"
node -e '
const fs = require("fs");
const [url, output] = process.argv.slice(1);
fetch(url)
  .then((response) => {
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  })
  .then((data) => {
    if (!Array.isArray(data.stories)) throw new Error("No stories in response");
    fs.writeFileSync(output, JSON.stringify(data));
    console.log("Snapshot: " + data.stories.length + " stories");
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
' "$SNAPSHOT_URL" "$BUILD/assets/pulse-news.json" || {
  echo "Could not read $SNAPSHOT_URL" >&2
  echo "Start Pulse with ./launch.sh, then run this script again." >&2
  exit 1
}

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
KEYSTORE="$HOME/.local/share/pulse/android-debug.keystore"
mkdir -p "$(dirname "$KEYSTORE")"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair \
    -keystore "$KEYSTORE" \
    -alias androiddebugkey \
    -storepass android \
    -keypass android \
    -dname "CN=Pulse Debug,O=Pulse,C=US" \
    -keyalg RSA -keysize 2048 -validity 10000 >/dev/null 2>&1
fi
"$TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --min-sdk-version "$MIN_SDK" \
  --out "$DIST/Pulse.apk" \
  "$BUILD/app.aligned.apk"

echo "Built $DIST/Pulse.apk"
ls -lh "$DIST/Pulse.apk"
