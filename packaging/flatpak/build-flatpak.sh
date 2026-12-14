#!/usr/bin/env bash
# Builds and signs dist/Pulse.flatpak. It does not install the bundle.
# No flatpak-builder or SDK is needed: it uses the installed GNOME runtime.

set -euo pipefail

DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd -- "$DIR/../.." && pwd -P)"
BUILD="$ROOT/build/flatpak"
APPDIR="$BUILD/appdir"
REPO="$BUILD/repo"
DIST="$ROOT/dist"
APP_ID="news.pulse.Pulse"
RUNTIME="org.gnome.Platform/x86_64/51"
NODE="$(command -v node || true)"
KEY_HOME="$HOME/.local/share/pulse/flatpak-gpg"
KEY_ID=""

[ -n "$NODE" ] || { echo "Missing Node" >&2; exit 1; }
flatpak info "$RUNTIME" >/dev/null 2>&1 || {
  echo "Missing runtime $RUNTIME. Install it with:" >&2
  echo "  flatpak install flathub $RUNTIME" >&2
  exit 1
}

rm -rf "$BUILD"
mkdir -p \
  "$APPDIR/files/pulse/bin" \
  "$APPDIR/files/bin" \
  "$APPDIR/files/share/applications" \
  "$APPDIR/files/share/icons/hicolor/scalable/apps" \
  "$REPO" "$DIST"

cp "$ROOT/server.mjs" "$APPDIR/files/pulse/"
cp -a "$ROOT/public" "$APPDIR/files/pulse/public"
cp "$NODE" "$APPDIR/files/pulse/bin/node"
cp "$DIR/pulse.sh" "$APPDIR/files/bin/pulse"
cp "$DIR/webview.py" "$APPDIR/files/pulse/webview.py"
cp "$DIR/news.pulse.Pulse.desktop" "$APPDIR/files/share/applications/"
cp "$ROOT/assets/pulse.svg" "$APPDIR/files/share/icons/hicolor/scalable/apps/news.pulse.Pulse.svg"
cp "$DIR/metadata" "$APPDIR/metadata"
chmod +x "$APPDIR/files/bin/pulse" "$APPDIR/files/pulse/bin/node"

flatpak build-finish \
  --share=network \
  --share=ipc \
  --socket=x11 \
  --device=dri \
  "$APPDIR" >/dev/null

mkdir -p "$KEY_HOME"
chmod 700 "$KEY_HOME"
if ! GNUPGHOME="$KEY_HOME" gpg --batch --list-secret-keys --with-colons 2>/dev/null | grep -q '^sec:'; then
  echo "Creating Flatpak signing key in $KEY_HOME…"
  GNUPGHOME="$KEY_HOME" gpg --batch --pinentry-mode loopback --passphrase '' \
    --quick-generate-key "Pulse Build <pulse-build@localhost>" rsa3072 sign never
fi
KEY_ID="$(GNUPGHOME="$KEY_HOME" gpg --batch --list-secret-keys --with-colons \
  | awk -F: '/^fpr:/{print $10; exit}')"
[ -n "$KEY_ID" ] || { echo "Could not find a Flatpak signing key" >&2; exit 1; }

GPG_KEY="$BUILD/pulse-signing-key.asc"
GNUPGHOME="$KEY_HOME" gpg --batch --armor --export "$KEY_ID" > "$GPG_KEY"
[ -s "$GPG_KEY" ] || { echo "Could not export the Flatpak signing key" >&2; exit 1; }

echo "Exporting and signing Flatpak…"
flatpak build-export --arch=x86_64 --gpg-sign="$KEY_ID" --gpg-homedir="$KEY_HOME" "$REPO" "$APPDIR"
flatpak build-update-repo --gpg-sign="$KEY_ID" --gpg-homedir="$KEY_HOME" "$REPO"
flatpak build-bundle --arch=x86_64 --gpg-sign="$KEY_ID" --gpg-homedir="$KEY_HOME" \
  --gpg-keys="$GPG_KEY" "$REPO" "$DIST/Pulse.flatpak" "$APP_ID" master

echo "Built and signed $DIST/Pulse.flatpak"
ls -lh "$DIST/Pulse.flatpak"
echo
echo "Install it with:"
echo "  flatpak install --user \"$DIST/Pulse.flatpak\""
