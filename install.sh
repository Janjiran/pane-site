#!/bin/sh
# Pane Relay installer for macOS. Run it as:  curl -fsSL https://pane.video/i | sh
#
# It downloads the notarized disk image from pane.video, checks that the app in it is signed by the Pane
# developer, copies it to Applications and opens it. No sudo, and nothing else on the Mac is touched. Pane (the
# iPhone and iPad app) types that line into a new Terminal window for "Install it on this Mac", and the window
# closes again when the installation went through.
#
# Everything is one function, called on the last line, so a download that stops halfway runs nothing.
# ASCII only: the sh of macOS (bash 3.2) misreads a non-ASCII character that follows a variable.

pane_relay_install() {
  set -eu
  team="RFX75MU9SU"
  site="https://pane.video"
  agent="PaneRelayInstaller/1 (Macintosh)"
  name="Pane Relay.app"

  say() { printf '%s\n' "$*"; }

  # Counts a step on pane.video (no identifier, no cookie). Never holds the installation up.
  report() {
    [ -n "${PANE_RELAY_DRY:-}" ] || curl -fsS -m 5 -A "$agent" -o /dev/null "$site/i/$1" 2>/dev/null || true
  }

  fail() {
    say ""
    say "Pane Relay was not installed: $2"
    say "To install it by hand, open $site/get in a browser on this Mac."
    report "failed-$1"
    exit 1
  }

  # Closes the Terminal window this ran in, once the installation went through. Only a window that was opened for
  # it: Terminal's own, with a shell less than a minute old when the script started (Pane opens a new window and
  # types the line at once). The shell is ended first, as closing the window would do: Terminal then closes the
  # window without asking, which it does not do while anything else still runs in it. A Terminal that was itself
  # started for this, with nothing going on in its other windows, quits.
  fresh=0
  young=0
  shell=$PPID
  tty=$(ps -o tty= -p $$ 2>/dev/null | tr -d ' ')
  # The tab client exits its own shell after success. Never close its containing window.
  if [ "${1:-}" != tab ] && [ "${TERM_PROGRAM:-}" = "Apple_Terminal" ]; then
    case "$(ps -o etime= -p "$shell" 2>/dev/null | tr -d ' ')" in 00:*) fresh=1 ;; esac
    case "$(ps -o etime= -p "$(pgrep -x Terminal | head -1)" 2>/dev/null | tr -d ' ')" in 00:*) young=1 ;; esac
  fi
  close_window() {
    [ "$fresh" = 1 ] || return 0
    case "$tty" in ttys*) ;; *) return 0 ;; esac
    say "This window closes by itself."
    (
      sleep 2
      kill -HUP "$shell" 2>/dev/null || true
      sleep 0.5
      osascript - "/dev/$tty" "$young" <<'APPLESCRIPT'
on run argv
  set t to item 1 of argv
  set young to (item 2 of argv) is "1"
  tell application "Terminal"
    repeat with w in windows
      try
        if (tty of selected tab of w) is t then close w
      end try
    end repeat
    if young then
      delay 0.5
      set idle to true
      repeat with w in windows
        try
          if busy of selected tab of w then set idle to false
        end try
      end repeat
      if idle then quit
    end if
  end tell
end run
APPLESCRIPT
    ) </dev/null >/dev/null 2>&1 &
  }

  [ "$(uname -s)" = "Darwin" ] || { say "Pane Relay runs on macOS only."; exit 1; }
  version=$(sw_vers -productVersion)
  [ "${version%%.*}" -ge 14 ] 2>/dev/null || fail os "it needs macOS 14 or later, and this Mac has $version."

  # True when version $1 is older than $2: dotted numbers, compared part by part. Anything else is not older.
  older() {
    [ -n "$1" ] && [ -n "$2" ] && [ "$1" != "$2" ] || return 1
    case "$1$2" in *[!0-9.]*) return 1 ;; esac
    [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$1" ]
  }

  # Opens Pane Relay with its pairing code showing: a running one opens its popover when it is opened again
  # (1.2 on), a fresh launch does so for --show-code. An older Pane Relay ignores both.
  show() {
    [ -n "${PANE_RELAY_DRY:-}" ] || open "$1" --args --show-code
  }

  # Already on this Mac. The newest release is only opened. An older one is replaced below: before 1.2 Pane
  # Relay did not show its code when opened on a Mac that had a paired device, so pairing one more from Pane
  # waited for a code that never came. When the site cannot say what the newest is, it is only opened.
  found=""
  have=""
  # The script's own arguments are not needed past this point.
  if [ -n "${PANE_RELAY_DEST:-}" ]; then set -- "$PANE_RELAY_DEST"; else set -- "/Applications" "$HOME/Applications"; fi
  for dir in "$@"; do
    [ -d "$dir/$name" ] || continue
    have=$(defaults read "$dir/$name/Contents/Info" CFBundleShortVersionString 2>/dev/null || true)
    latest=${PANE_RELAY_LATEST:-$(curl -fsS -m 8 -A "$agent" "$site/download/latest.json" 2>/dev/null |
      sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([0-9.]*\)".*/\1/p' | head -1)}
    if older "$have" "$latest"; then
      say "Pane Relay $have is on this Mac. Updating it to $latest."
      found=$dir
      break
    fi
    say "Pane Relay is already on this Mac. Opening it."
    show "$dir/$name"
    report already
    say "It is in the menu bar. Pane pairs when it sees the code."
    close_window
    return 0
  done

  tmp=$(mktemp -d "${TMPDIR:-/tmp}/pane-relay.XXXXXX")
  # Leaves nothing behind, and keeps the exit status the installation ended with.
  cleanup() {
    status=$?
    hdiutil detach "$tmp/volume" -quiet >/dev/null 2>&1 || true
    rm -rf "$tmp"
    exit "$status"
  }
  trap cleanup EXIT

  image=${PANE_RELAY_DMG:-}
  if [ -z "$image" ]; then
    say "Downloading Pane Relay..."
    image="$tmp/PaneRelay.dmg"
    curl -fsSL -A "$agent" -o "$image" "$site/download/PaneRelay.dmg?s=install" || fail download "the download did not finish."
  fi

  mkdir "$tmp/volume"
  hdiutil attach "$image" -nobrowse -readonly -noautoopen -mountpoint "$tmp/volume" -quiet >/dev/null 2>&1 ||
    fail image "the disk image could not be opened."
  app="$tmp/volume/$name"
  [ -d "$app" ] || fail image "the disk image does not hold Pane Relay."

  # Only the app signed by the Pane developer gets installed.
  codesign --verify --deep --strict "$app" >/dev/null 2>&1 || fail signature "its signature is not valid."
  signed=$(codesign -dv "$app" 2>&1 | sed -n 's/^TeamIdentifier=//p')
  [ "$signed" = "$team" ] || fail signature "it is not signed by the Pane developer."

  # Applications, or the user's own Applications folder on an account that may not write there.
  dest=${PANE_RELAY_DEST:-$found}
  if [ -z "$dest" ]; then
    dest="/Applications"
    [ -w "$dest" ] || dest="$HOME/Applications"
  fi
  mkdir -p "$dest" || fail copy "$dest could not be created."
  if [ -n "$found" ]; then
    # The old one makes way, only now that the new one is here and its signature checked. Its settings, its
    # pairing and its license live outside the app and stay.
    [ -n "${PANE_RELAY_DRY:-}" ] || pkill -x PaneRelay 2>/dev/null || true
    [ -n "${PANE_RELAY_DRY:-}" ] || sleep 1
    rm -rf "$dest/$name" || fail copy "the old Pane Relay in $dest could not be replaced."
  fi
  say "Installing it in ${dest}..."
  ditto "$app" "$dest/$name" || fail copy "it could not be copied to $dest."

  show "$dest/$name"
  if [ -n "$found" ]; then report updated; else report opened; fi
  say "Pane Relay is open in the menu bar. Pane pairs when it sees the code."
  close_window
}

pane_relay_install "$@"
