#!/usr/bin/env bash
# Registers Pulse with your desktop so it launches like a normal app.
#
#   ./install.sh              add "Pulse News" to the application menu
#   ./install.sh --desktop    also put a shortcut on the desktop
#   ./install.sh --uninstall  remove both again
#
# Nothing here needs root: everything lands in your own XDG directories.

set -uo pipefail

DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ENTRY="$APPS_DIR/pulse.desktop"
LAUNCHER="$DIR/launch.sh"
ICON="$DIR/assets/pulse.svg"
DESKTOP_DIR=""

WANT_DESKTOP=0
UNINSTALL=0

for arg in "$@"; do
  case "$arg" in
    --desktop) WANT_DESKTOP=1 ;;
    --uninstall | --remove) UNINSTALL=1 ;;
    -h | --help)
      sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (try --help)" >&2
      exit 2
      ;;
  esac
done

desktop_dir() {
  local dir=""
  if command -v xdg-user-dir >/dev/null 2>&1; then
    dir="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  fi
  if [ -z "$dir" ] || [ "$dir" = "$HOME" ]; then
    dir="$HOME/Desktop"
  fi
  printf '%s' "$dir"
}

refresh_menu() {
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
  fi
}

if [ "$UNINSTALL" -eq 1 ]; then
  rm -f "$ENTRY"
  DESKTOP_DIR="$(desktop_dir)"
  rm -f "$DESKTOP_DIR/pulse.desktop"
  refresh_menu
  echo "Removed the Pulse shortcut(s)."
  exit 0
fi

[ -f "$LAUNCHER" ] || { echo "launch.sh is missing next to install.sh" >&2; exit 1; }
[ -f "$ICON" ] || { echo "assets/pulse.svg is missing" >&2; exit 1; }

chmod +x "$LAUNCHER" "$DIR/install.sh" 2>/dev/null || true
mkdir -p "$APPS_DIR" || { echo "Could not create $APPS_DIR" >&2; exit 1; }

cat >"$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Pulse News
GenericName=News Reader
Comment=Live headlines from 74 publishers, grouped by story coverage
Exec=/bin/bash "$LAUNCHER"
Icon=$ICON
Terminal=false
Categories=Network;News;Feed;
Keywords=news;rss;headlines;aggregator;
StartupNotify=true
EOF
chmod +x "$ENTRY"
refresh_menu

echo "Added \"Pulse News\" to your application menu."

if [ "$WANT_DESKTOP" -eq 1 ]; then
  DESKTOP_DIR="$(desktop_dir)"
  if mkdir -p "$DESKTOP_DIR" 2>/dev/null && cp "$ENTRY" "$DESKTOP_DIR/pulse.desktop" 2>/dev/null; then
    chmod +x "$DESKTOP_DIR/pulse.desktop"
    if command -v gio >/dev/null 2>&1; then
      gio set "$DESKTOP_DIR/pulse.desktop" metadata::trusted true >/dev/null 2>&1 || true
    fi
    echo "Added a desktop shortcut in $DESKTOP_DIR."
  else
    echo "Could not write to $DESKTOP_DIR — the menu entry still works." >&2
  fi
fi

cat <<EOF

Launch it from the app menu, or directly:

  "$LAUNCHER"

The first start takes a second or two while the feeds load. The server keeps
running in the background afterwards, so the next click opens instantly.
Remove the shortcut again with: "$DIR/install.sh" --uninstall
EOF
