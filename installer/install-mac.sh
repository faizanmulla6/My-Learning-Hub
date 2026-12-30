#!/bin/bash
# Installs, updates or removes My Learning Hub on a Mac.
#   From a copy of the project:  bash installer/install-mac.sh
#   Without one:                 see "Mac" in README.md
#   Remove:                      bash installer/install-mac.sh --uninstall
# Needs no password, and puts nothing outside the two folders it names.
set -euo pipefail

REPO="faizanmulla6/My-Learning-Hub"
REF="${HUB_REF:-main}"
NAME="My Learning Hub"
ROOT="$HOME/Library/Application Support/$NAME"
PYTHON_VERSION="3.13"
NODE_LINE="latest-v24.x"

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
note() { printf '  %s\n' "$1"; }
fail() { printf '\n%s\n' "$1" >&2; exit 1; }

ask() {
  [ "$YES" = 1 ] && return 0
  local answer
  # Read from the keyboard, because the script itself may be arriving on standard input.
  { printf '\n%s [y/N] ' "$1" > /dev/tty && read -r answer < /dev/tty; } 2>/dev/null \
    || fail "Run this in Terminal, or add --yes."
  case "$answer" in y|Y|yes|Yes) return 0 ;; *) return 1 ;; esac
}

fetch() { curl -fL --proto '=https' --retry 2 --connect-timeout 15 -sS "$1" -o "$2" || fail "Could not download $1
Check your connection and run this again."; }

check_sha() { # file, expected
  [ -n "$2" ] && [ "$(shasum -a 256 "$1" | cut -d' ' -f1)" = "$2" ] \
    || fail "A download did not match its published checksum, so it was not used. Run this again."
}

choose_app_folder() {
  if [ -n "${HUB_APPS_DIR:-}" ]; then APPS="$HUB_APPS_DIR"
  elif [ -w /Applications ]; then APPS="/Applications"
  else APPS="$HOME/Applications"; fi
  BUNDLE="$APPS/$NAME.app"
}

# Only ever replace or remove an app this installer made.
is_our_bundle() {
  [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$BUNDLE/Contents/Info.plist" 2>/dev/null)" = "app.mylearninghub.desktop" ]
}

quit_app() {
  if pgrep -f "$BUNDLE/Contents/MacOS/" >/dev/null 2>&1; then
    osascript -e "tell application \"$BUNDLE\" to quit" >/dev/null 2>&1 || true
  fi
  [ -x "$ROOT/app/desktop/mac/hub.sh" ] && "$ROOT/app/desktop/mac/hub.sh" stop || true
}

get_source() {
  local here=""
  [ -n "${BASH_SOURCE[0]:-}" ] && here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." 2>/dev/null && pwd || true)"
  mkdir "$TMP/app"
  if [ -n "$here" ] && [ -f "$here/server/app.py" ] && [ -f "$here/installer/install-mac.sh" ]; then
    say "Copying the app from $here"
    # Leave out everything personal: the library, uploads, sign-ins and keys.
    tar -C "$here" -cf - --exclude './.git' --exclude './.venv' --exclude './.credentials' \
      --exclude './.env' --exclude './.env.local' --exclude './learning_hub.db*' --exclude './uploads' \
      --exclude './backups' --exclude './docs' --exclude './pr-screenshots' --exclude './.claude' --exclude './.*_cache' \
      --exclude 'node_modules' --exclude './frontend/dist' --exclude '__pycache__' . | tar -C "$TMP/app" -xf -
  else
    say "Downloading the app"
    fetch "https://github.com/$REPO/archive/$REF.tar.gz" "$TMP/app.tar.gz"
    tar -C "$TMP/app" --strip-components 1 -xzf "$TMP/app.tar.gz"
  fi
  [ -f "$TMP/app/desktop/mac/hub.sh" ] || fail "This version of the app has no Mac support yet."
}

get_uv() {
  UV="$(command -v uv || true)"
  [ -n "$UV" ] && return
  local file="uv-$ARCH_UV-apple-darwin.tar.gz" base="https://github.com/astral-sh/uv/releases/latest/download"
  fetch "$base/$file" "$TMP/$file"
  fetch "$base/$file.sha256" "$TMP/uv.sha"
  check_sha "$TMP/$file" "$(cut -d' ' -f1 "$TMP/uv.sha")"
  tar -C "$TMP" --strip-components 1 -xzf "$TMP/$file"
  UV="$TMP/uv"
}

install_python() {
  say "Setting up Python"
  get_uv
  export UV_PYTHON_INSTALL_DIR="$ROOT/python" UV_NO_CONFIG=1
  # The app gets its own Python, so updating or removing another one cannot break it.
  if ! "$ROOT/venv/bin/python" -c "" 2>/dev/null; then
    "$UV" python install --quiet --no-bin "$PYTHON_VERSION" || fail "Python could not be downloaded. Check your connection and run this again."
    "$UV" venv --quiet --clear --seed --managed-python --python "$PYTHON_VERSION" "$ROOT/venv"
  fi
  "$UV" pip install --quiet --python "$ROOT/venv/bin/python" -r "$TMP/app/requirements.txt" -r "$TMP/app/requirements-mcp.txt" \
    || fail "The Python packages could not be installed. Check your connection and run this again."
}

node_is_new_enough() {
  command -v npm >/dev/null && node -e '
    const [a, b] = process.versions.node.split(".").map(Number)
    process.exit((a === 20 && b >= 19) || (a === 22 && b >= 12) || a > 22 ? 0 : 1)' 2>/dev/null
}

build_pages() {
  say "Building the app's pages (a minute or two)"
  if ! node_is_new_enough; then
    note "Using a temporary copy of Node.js. It is deleted afterwards."
    local base="https://nodejs.org/dist/$NODE_LINE" line file
    fetch "$base/SHASUMS256.txt" "$TMP/node.sums"
    line="$(grep "darwin-$ARCH_NODE.tar.gz\$" "$TMP/node.sums" || true)"
    file="${line##* }"
    [ -n "$file" ] || fail "Node.js has no download for this Mac."
    fetch "$base/$file" "$TMP/$file"
    check_sha "$TMP/$file" "${line%% *}"
    mkdir "$TMP/node" && tar -C "$TMP/node" --strip-components 1 -xzf "$TMP/$file"
    export PATH="$TMP/node/bin:$PATH"
  fi
  (cd "$TMP/app/frontend" && npm ci --no-audit --no-fund && npm run build) > "$TMP/build.log" 2>&1 \
    || { tail -n 15 "$TMP/build.log" >&2; fail "The pages could not be built. Nothing was changed."; }
  [ -f "$TMP/app/frontend/dist/index.html" ] || fail "The pages could not be built. Nothing was changed."
  rm -rf "$TMP/app/frontend/node_modules"
}

make_bundle() {
  local made="$TMP/$NAME.app" plist
  sed "s|@HUB@|$ROOT/app/desktop/mac/hub.sh|" "$TMP/app/desktop/mac/app.applescript" > "$TMP/app.applescript"
  osacompile -s -o "$made" "$TMP/app.applescript" 2>/dev/null || fail "The app could not be made. Nothing was changed."
  plist="$made/Contents/Info.plist"
  cp "$TMP/app/desktop/mac/AppIcon.icns" "$made/Contents/Resources/AppIcon.icns"
  rm -f "$made/Contents/Resources/Assets.car"
  plutil -remove CFBundleIconName "$plist" >/dev/null 2>&1 || true
  plutil -replace CFBundleIconFile -string AppIcon "$plist"
  plutil -replace CFBundleIdentifier -string app.mylearninghub.desktop "$plist"
  plutil -replace CFBundleName -string "$NAME" "$plist"
  plutil -replace CFBundleDisplayName -string "$NAME" "$plist"
  codesign --force --sign - "$made" 2>/dev/null || fail "The app could not be signed for this Mac. Nothing was changed."
}

install_app() {
  [ -e "$BUNDLE" ] && ! is_our_bundle && fail "$BUNDLE already exists and was not made by this installer. Move it first."
  say "$NAME"
  note "App:      $BUNDLE"
  note "Library:  $ROOT/library"
  note "Downloads its own Python and packages, about 200 MB in all."
  if [ -d "$ROOT/app" ]; then note "This updates the installed version. Your library is kept."; fi
  ask "Install?" || fail "Nothing was changed."

  mkdir -p "$ROOT" "$APPS"
  chmod 700 "$ROOT"
  get_source
  build_pages
  chmod +x "$TMP/app/desktop/mac/hub.sh"
  make_bundle
  quit_app
  install_python

  # Swap at the end, so a failure above leaves the old version working.
  rm -rf "$ROOT/app.old"
  if [ -d "$ROOT/app" ]; then mv "$ROOT/app" "$ROOT/app.old"; fi
  mv "$TMP/app" "$ROOT/app"
  mkdir -p "$ROOT/library"
  rm -rf "$ROOT/app.old" "$BUNDLE"
  mv "$TMP/$NAME.app" "$BUNDLE"

  say "Installed. Open $NAME from Applications or Spotlight."
  note "Quit it from the Dock to stop it. Run this again to update."
  [ "${HUB_NO_WINDOW:-}" = 1 ] || open "$BUNDLE"
}

uninstall_app() {
  say "Remove $NAME"
  note "Your library stays in $ROOT/library"
  ask "Remove the app?" || fail "Nothing was changed."
  quit_app
  if is_our_bundle; then rm -rf "$BUNDLE"; fi
  rm -rf "$ROOT/app" "$ROOT/app.old" "$ROOT/venv" "$ROOT/python"
  rm -f "$ROOT/server.log" "$ROOT/server.state"
  say "Removed. To delete your library too, move this folder to the Trash:"
  note "$ROOT"
}

main() {
  YES=0
  local action=install arg
  for arg in "$@"; do
    case "$arg" in
      --yes) YES=1 ;;
      --uninstall) action=uninstall ;;
      *) fail "Unknown option $arg. Use --yes or --uninstall." ;;
    esac
  done
  [ "$(uname -s)" = Darwin ] || fail "This installer is for Macs. See README.md for Windows and Linux."
  [ "$(id -u)" != 0 ] || fail "Run this without sudo."
  case "$(uname -m)" in
    arm64) ARCH_UV=aarch64 ARCH_NODE=arm64 ;;
    *) ARCH_UV=x86_64 ARCH_NODE=x64 ;;
  esac
  choose_app_folder
  if [ "$action" = uninstall ]; then uninstall_app; return; fi
  mkdir -p "$ROOT"
  # Same disk as the install, so the final move cannot stop half way.
  TMP="$(mktemp -d "$ROOT/.install.XXXXXX")"
  trap 'rm -rf "$TMP"' EXIT
  install_app
}

# Kept on the last line, so a download that is cut short runs nothing.
main "$@"
