#!/bin/sh
# Makes the README's screenshots and puts them in assets/screenshots:
#   ./make.sh                    all of them
#   SCENES=overview ./make.sh    only those scenes
#   OUT=/tmp/shots ./make.sh     elsewhere, to compare first
# See README.md for what it needs, and for keeping the mouse on the Mac's own display.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"

(cd "$repo" && npm run compile >/dev/null)
mkdir -p "$here/.work"
# Lists the windows, to photograph only the test VS Code's (built once)
[ -x "$here/.work/winlist" ] || swiftc -O "$here/winlist.swift" -o "$here/.work/winlist"
rm -rf "$here/.work/png"
node "$here/launch.js" 2>&1 | grep -E '^(shot|scene failed)' || true
python3 "$here/crop.py"
