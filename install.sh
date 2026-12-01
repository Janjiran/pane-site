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

  # Already on this Mac: opening it is all that is left to do.
  if [ -z "${PANE_RELAY_DEST:-}" ]; then
    for dir in "/Applications" "$HOME/Applications"; do
      if [ -d "$dir/$name" ]; then
        say "Pane Relay is already on this Mac. Opening it."
        [ -n "${PANE_RELAY_DRY:-}" ] || open "$dir/$name"
        report already
        say "It is in the menu bar. Pane pairs when it sees the code."
        close_window
        return 0
      fi
    done
  fi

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
  dest=${PANE_RELAY_DEST:-}
  if [ -z "$dest" ]; then
    dest="/Applications"
    [ -w "$dest" ] || dest="$HOME/Applications"
  fi
  mkdir -p "$dest" || fail copy "$dest could not be created."
  say "Installing it in ${dest}..."
  ditto "$app" "$dest/$name" || fail copy "it could not be copied to $dest."

  [ -n "${PANE_RELAY_DRY:-}" ] || open "$dest/$name"
  report opened
  say "Pane Relay is open in the menu bar. Pane pairs when it sees the code."
  close_window
}

pane_relay_install "$@"
