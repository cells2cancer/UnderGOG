#!/bin/sh
# @NAME@ for Linux. Run it with:  bash @FILE@
# It installs for you only, in your home folder. No password is needed. To take it off again:  bash @FILE@ --uninstall
set -e
NAME="@NAME@"; BIN=@BIN@; DATA="@DATA@"; SERVER=@SERVER@
ROOT="${XDG_DATA_HOME:-$HOME/.local/share}"; DIR="$ROOT/$BIN-app"; APPS="$ROOT/applications"; CMD="$HOME/.local/bin/$BIN"; UNIT="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
say() { printf '%s\n' "$*"; }
stop() { if command -v systemctl >/dev/null 2>&1; then systemctl --user stop "$BIN" 2>/dev/null || true; fi; for p in /proc/[0-9]*; do if [ "$(readlink "$p/exe" 2>/dev/null | sed 's/ (deleted)$//')" = "$DIR/$BIN" ]; then kill "${p#/proc/}" 2>/dev/null || true; fi; done; }
if [ "$1" = "--uninstall" ]; then
  stop; sleep 1; rm -rf "$DIR"; rm -f "$APPS/$BIN.desktop" "$CMD" "${XDG_CONFIG_HOME:-$HOME/.config}/autostart/$BIN.desktop" "$UNIT/$BIN.service"
  say "$NAME is gone. Your settings are still in ${XDG_CONFIG_HOME:-$HOME/.config}/$DATA. Your games were not touched."; exit 0
fi
if [ "$(uname -m)" != "x86_64" ]; then say "$NAME needs a 64-bit Intel or AMD computer. This one is $(uname -m)."; exit 1; fi
for c in tar tail sha256sum; do command -v $c >/dev/null 2>&1 || { say "This needs the program \"$c\". Install it, then try again."; exit 1; }; done
say "Checking the download..."
if [ "$(tail -n +@LINE@ "$0" | sha256sum | cut -d' ' -f1)" != "@SUM@" ]; then say "This file is damaged or wasn't downloaded completely. Download it again."; exit 1; fi
say "Installing $NAME..."
rm -rf "$DIR.new"; mkdir -p "$DIR.new" "$APPS" "$HOME/.local/bin"
if command -v xz >/dev/null 2>&1; then tail -n +@LINE@ "$0" | xz -dc | tar x -C "$DIR.new" --no-same-owner
elif command -v python3 >/dev/null 2>&1; then tail -n +@LINE@ "$0" | python3 -c 'import lzma,sys,shutil; shutil.copyfileobj(lzma.open(sys.stdin.buffer), sys.stdout.buffer)' | tar x -C "$DIR.new" --no-same-owner
else say 'This needs the program "xz". Install it, then try again.'; rm -rf "$DIR.new"; exit 1; fi
stop; rm -rf "$DIR"; mv "$DIR.new" "$DIR"; ln -sf "$DIR/start" "$CMD"
cat > "$APPS/$BIN.desktop" <<D
[Desktop Entry]
Type=Application
Name=$NAME
Comment=@COMMENT@
Exec="$DIR/start" %U
Icon=$DIR/icon.png
Terminal=false
Categories=Game;
StartupWMClass=$BIN
D
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" >/dev/null 2>&1 || true
if [ -n "$DISPLAY$WAYLAND_DISPLAY" ]; then
  if command -v setsid >/dev/null 2>&1; then setsid "$DIR/start" >/dev/null 2>&1 < /dev/null & else nohup "$DIR/start" >/dev/null 2>&1 < /dev/null & fi
  say "Done. $NAME is opening. Later, find it in your apps menu."
elif [ $SERVER = 1 ]; then
  OUT="${XDG_CONFIG_HOME:-$HOME/.config}/$DATA/status.txt"; rm -f "$OUT"; mkdir -p "$UNIT"
  cat > "$UNIT/$BIN.service" <<D
[Unit]
Description=$NAME
After=network-online.target
[Service]
ExecStart="$DIR/start" --hidden $2
Restart=on-failure
[Install]
WantedBy=default.target
D
  sed -i 's/ *$//' "$UNIT/$BIN.service"
  if command -v systemctl >/dev/null 2>&1 && systemctl --user daemon-reload 2>/dev/null && systemctl --user enable --now "$BIN" 2>/dev/null; then
    loginctl enable-linger 2>/dev/null || say "To keep it running after you log out, run:  sudo loginctl enable-linger $(id -un)"
  else nohup "$DIR/start" --hidden >/dev/null 2>&1 < /dev/null & say "It runs now, but won't start by itself after a restart on this computer."; fi
  say "Starting..."; n=0; while [ ! -s "$OUT" ] && [ $n -lt 40 ]; do sleep 1; n=$((n+1)); done; sleep 3; say ""; cat "$OUT" 2>/dev/null || say "It hasn't answered yet. Check later with:  $CMD --status"
  say ""; say "Show this again:             $CMD --status"; say "Pick your backup folder:     $CMD --folder=/path/to/GOG-Backup"
else say "Done. Open $NAME from your apps menu."; fi
exit 0
