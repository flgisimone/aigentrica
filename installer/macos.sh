#!/bin/bash
# AIgentrica Installer for macOS (F161-14), built by scripts/installer-build.ts from installer/macos.sh. It finds or
# downloads Node, checks and extracts AIgentrica's package and starts the page that installs it. No administrator, no
# program outside the system's folders, nothing downloaded before a yes. Files shared with the page: installer/README.md.
set -u
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
unset NODE_OPTIONS NODE_PATH CDPATH
cd / || exit 1

NODE_VERSION=@@NODE_VERSION@@
NODE_URL=@@NODE_URL@@
PACKAGE_URL=@@PACKAGE_URL@@
PACKAGE_SHA512=@@PACKAGE_SHA512@@
PROTOCOL=@@PROTOCOL@@
CURL=/usr/bin/curl
OSASCRIPT=/usr/bin/osascript
PAGE_WAIT=30
ICON="$(dirname "$0")/AIgentrica.icns"

if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then
  ARCH=arm64 NODE_SHA256=@@NODE_SHA256_ARM64@@ NODE_MB=@@NODE_MB_ARM64@@
else
  ARCH=x64 NODE_SHA256=@@NODE_SHA256_X64@@ NODE_MB=@@NODE_MB_X64@@
fi

case "$(defaults read -g AppleLanguages 2>/dev/null | sed -n 's/^ *"\{0,1\}\([a-z][a-z]*\).*/\1/p' | head -1)" in
it)
  UI=it
@@TEXTS_IT@@
  ;;
*)
  UI=en
@@TEXTS_EN@@
  ;;
esac

ROOT="$HOME/.aigentrica"
DIR="$ROOT/installer"
OWN="$ROOT/node"
WORK="" WAIT="" PAGE="" OWNED="" REPLACED="" WHY=""

# text MESSAGE NAME VALUE: the message with {NAME} filled in.
text() { printf '%s' "${1//"{$2}"/$3}"; }

# ask MESSAGE CANCEL OK: 0 for OK. The values are arguments, never part of the AppleScript.
ask() {
  "$OSASCRIPT" -e 'on run argv' -e 'activate' \
    -e 'display dialog (item 1 of argv) with title "AIgentrica Installer" buttons {item 2 of argv, item 3 of argv} default button 2 cancel button 1 with icon (POSIX file (item 4 of argv))' \
    -e 'end run' "$1" "$2" "$3" "$ICON" >/dev/null 2>&1
}

# tell MESSAGE: one button.
tell() {
  "$OSASCRIPT" -e 'on run argv' -e 'activate' \
    -e 'display dialog (item 1 of argv) with title "AIgentrica Installer" buttons {item 2 of argv} default button 1 with icon (POSIX file (item 3 of argv))' \
    -e 'end run' "$1" "$MSG_CLOSE" "$ICON" >/dev/null 2>&1
}

# One window for the whole wait: a new one at each step would move the focus (A11Y-161-23).
open_wait() {
  "$OSASCRIPT" -e 'on run argv' -e 'activate' \
    -e 'display dialog (item 1 of argv) with title "AIgentrica Installer" buttons {item 2 of argv} cancel button 1 with icon (POSIX file (item 3 of argv))' \
    -e 'end run' "$MSG_WAITING" "$MSG_CANCEL" "$ICON" >/dev/null 2>&1 &
  WAIT=$!
}
close_wait() {
  [ -n "$WAIT" ] && kill "$WAIT" 2>/dev/null && wait "$WAIT" 2>/dev/null
  WAIT=""
}
cancelled() { [ -n "$WAIT" ] && ! kill -0 "$WAIT" 2>/dev/null; }

# older A B: whether version A comes before B.
older() {
  local a b i
  IFS=. read -r -a a <<<"$1"
  IFS=. read -r -a b <<<"$2"
  for i in 0 1 2; do
    [ "${a[i]:-0}" -lt "${b[i]:-0}" ] && return 0
    [ "${a[i]:-0}" -gt "${b[i]:-0}" ] && return 1
  done
  return 1
}

# The version of a Node that fits (22 or newer, with an npm next to it that can verify a download), otherwise nothing.
version_of() { "$1" -p @@NODE_FITS@@ 2>/dev/null; }
ok() { [ -x "$1" ] && [ -n "$(version_of "$1")" ]; }
@@PICK@@

# The start time tells a live process from another one that got the same pid after a restart.
started() { TZ=UTC0 LC_ALL=C ps -o lstart= -p "$1" 2>/dev/null | tr -s ' ' | sed 's/ $//'; }

# write_lock PID PHASE FILE
write_lock() { printf '%s\n%s\n%s\n' "$1" "$(started "$1")" "$2" >"$3"; }

# 0 taken; 1 held by another installer, with its phase in HOLDER; 2 the folder cannot be written.
# ponytail: two files that find the same dead lock at the same moment can both take it, as takeLock in launcher/files.ts.
take_lock() {
  local pid start new="$DIR/lock.$$" i
  [ ! -L "$ROOT" ] && [ ! -L "$DIR" ] && mkdir -p "$DIR" 2>/dev/null && [ -O "$ROOT" ] && [ -O "$DIR" ] || return 2
  write_lock $$ download "$new" 2>/dev/null || return 2
  for i in 1 2; do
    if ln "$new" "$DIR/lock" 2>/dev/null; then
      rm -f "$new"
      OWNED=1
      rm -rf "$DIR"/work.* "$DIR/connected" "$DIR/open"
      return 0
    fi
    pid="" start="" HOLDER=""
    { read -r pid && read -r start && read -r HOLDER; } 2>/dev/null <"$DIR/lock"
    if [ -n "$start" ] && [ "$(started "$pid")" = "$start" ]; then
      rm -f "$new"
      return 1
    fi
    rm -f "$DIR/lock"
  done
  rm -f "$new"
  return 2
}

finish() {
  trap - EXIT
  close_wait
  if [ -n "$OWNED" ]; then
    rm -rf "$DIR"
    rmdir "$ROOT" 2>/dev/null
  fi
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

# step COMMAND…: runs a program and stops it if the user closes the waiting window (130).
step() {
  "$@" 2>/dev/null &
  local job=$!
  while kill -0 "$job" 2>/dev/null; do
    if cancelled; then
      kill "$job" 2>/dev/null
      wait "$job" 2>/dev/null
      return 130
    fi
    sleep 0.2
  done
  wait "$job"
}

# fetch URL FILE SITE BITS FINGERPRINT: -q first, so that no ~/.curlrc counts (SEC-161-33).
fetch() {
  step "$CURL" -q --proto "=$PROTOCOL" --fail --silent --connect-timeout 20 --speed-limit 1000 --speed-time 60 --max-time 3600 --output "$2" "$1"
  case $? in
  0) ;;
  130) return 130 ;;
  23) WHY="$MSG_DISK"; return 1 ;;
  *) WHY="$(text "$MSG_NETWORK" site "$3")"; return 1 ;;
  esac
  [ "$(shasum -a "$4" "$2" 2>/dev/null | cut -d ' ' -f 1)" = "$5" ] && return 0
  rm -f "$2"
  WHY="$(text "$MSG_MISMATCH" site "$3")"
  return 1
}

# Node and the package, downloaded and checked in WORK; ~/.aigentrica/node changes only when both are there.
prepare() {
  local name="node-v$NODE_VERSION-darwin-$ARCH"
  WHY="$MSG_DISK"
  WORK="$(mktemp -d "$DIR/work.XXXXXX" 2>/dev/null)" || return 1
  if [ -n "$NEED_NODE" ]; then
    fetch "$NODE_URL/v$NODE_VERSION/$name.tar.xz" "$WORK/node.tar.xz" nodejs.org 256 "$NODE_SHA256" || return
  fi
  fetch "$PACKAGE_URL" "$WORK/package.tgz" registry.npmjs.org 512 "$PACKAGE_SHA512" || return
  WHY="$MSG_DISK"
  if [ -n "$NEED_NODE" ]; then
    mkdir "$WORK/node" 2>/dev/null || return 1
    # Without the headers for compiling: 65 MB nobody uses here.
    step tar -xJf "$WORK/node.tar.xz" -C "$WORK/node" --exclude "$name/include" --strip-components 1 || return
    rm -f "$WORK/node.tar.xz"
    [ "$("$WORK/node/bin/node" -v 2>/dev/null)" = "v$NODE_VERSION" ] || return 1
  fi
  step tar -xzf "$WORK/package.tgz" -C "$WORK" || return
  rm -f "$WORK/package.tgz"
  [ -f "$WORK/package/dist/mcp/src/server.js" ] || return 1
  [ -z "$NEED_NODE" ] || swap_node
}

swap_node() {
  if [ -e "$OWN" ] || [ -L "$OWN" ]; then
    mv "$OWN" "$WORK/node.old" 2>/dev/null || return 1
  fi
  if ! mv "$WORK/node" "$OWN" 2>/dev/null; then
    [ -e "$WORK/node.old" ] && mv "$WORK/node.old" "$OWN" 2>/dev/null
    return 1
  fi
  rm -rf "$WORK/node.old"
  NODE="$OWN/bin/node" NEED_NODE=""
}

# The page's process outlives this one and from here on holds the lock.
start_page() {
  rm -f "$DIR/connected" "$DIR/open"
  (cd "$HOME" && exec nohup "$NODE" "$WORK/package/dist/mcp/src/server.js" installer --lang "$UI" ${REPLACED:+--node-updated}) </dev/null >/dev/null 2>&1 &
  PAGE=$!
  disown
  write_lock "$PAGE" page "$DIR/lock.$$" && mv -f "$DIR/lock.$$" "$DIR/lock"
}

# wait_page PID: 0 when a browser opened the page, 1 when it did not in time or the process ended, 130 if cancelled.
wait_page() {
  local end=$((SECONDS + PAGE_WAIT))
  while [ "$SECONDS" -lt "$end" ]; do
    [ -e "$DIR/connected" ] && return 0
    cancelled && return 130
    kill -0 "$1" 2>/dev/null || return 1
    sleep 0.2
  done
  return 1
}

if [ "$(id -u)" = 0 ]; then
  printf '%s\n' "$MSG_ROOT" >&2
  exit 1
fi
SYSTEM="$(sw_vers -productVersion)"
if older "$SYSTEM" @@MACOS_MINIMUM@@; then
  tell "$(text "$MSG_OLDSYSTEM" version "macOS $SYSTEM")"
  exit 1
fi

# One installer at a time (SEC-161-32). With a page already open, it is opened again (UX-161-17).
while :; do
  take_lock
  case $? in
  0) break ;;
  1)
    MSG="$MSG_BUSY"
    if [ "$HOLDER" = page ]; then
      read -r PAGE <"$DIR/lock"
      rm -f "$DIR/connected"
      : >"$DIR/open"
      wait_page "$PAGE" && exit 0
      MSG="$MSG_NOPAGE"
    fi
    ;;
  *) MSG="$MSG_DISK" ;;
  esac
  ask "$MSG" "$MSG_CLOSE" "$MSG_RETRY" || exit 0
done

# AIgentrica's own Node is replaced only by a newer one (SEC-161-23); a Node of the user's is never touched.
NEED_NODE=1 NODE="" HAVE=""
if [ -e "$OWN" ] || [ -L "$OWN" ]; then
  HAVE="$("$OWN/bin/node" -p process.versions.node 2>/dev/null)"
  if [ -n "$HAVE" ] && ok "$OWN/bin/node" && ! older "$HAVE" "$NODE_VERSION"; then
    NODE="$OWN/bin/node" NEED_NODE=""
  fi
else
  NODE="$(pick)"
  [ -n "$NODE" ] && NEED_NODE="" HAVE="$(version_of "$NODE")"
fi
if [ -z "$NEED_NODE" ]; then
  CONFIRM="$(text "$MSG_CONFIRMONLY" version "$HAVE")"
elif [ -n "$HAVE" ]; then
  REPLACED=1
  CONFIRM="$(text "$(text "$MSG_CONFIRMREPLACE" version "$HAVE")" mb "$NODE_MB")"
else
  CONFIRM="$(text "$MSG_CONFIRMNODE" mb "$NODE_MB")"
fi
ask "$CONFIRM" "$MSG_CANCEL" "$MSG_DOWNLOAD" || exit 0

while :; do
  open_wait
  prepare
  case $? in
  0) break ;;
  130) exit 0 ;;
  esac
  close_wait
  rm -rf "$DIR"/work.*
  ask "$WHY" "$MSG_CLOSE" "$MSG_RETRY" || exit 0
done

start_page
while :; do
  wait_page "$PAGE"
  RESULT=$?
  if [ "$RESULT" = 0 ]; then
    OWNED=""
    exit 0
  fi
  [ "$RESULT" = 130 ] || { close_wait; ask "$MSG_NOPAGE" "$MSG_CLOSE" "$MSG_RETRY" && RESULT=1 || RESULT=130; }
  if [ "$RESULT" = 130 ]; then
    kill "$PAGE" 2>/dev/null
    exit 0
  fi
  open_wait
  if ! kill -0 "$PAGE" 2>/dev/null; then
    start_page
  elif [ ! -e "$DIR/connected" ]; then
    : >"$DIR/open"
  fi
done
