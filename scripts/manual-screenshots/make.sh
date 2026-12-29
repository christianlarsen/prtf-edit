#!/bin/sh
# Makes the manual's screenshots and puts them in manual/public/screenshots:
#   ./make.sh                             all of them
#   SCENES=ui-tree,ui-edit-field ./make.sh    only those scenes
#   OUT=/tmp/shots ./make.sh              elsewhere, to compare first
# See README.md for what it needs, and for keeping the mouse on the Mac's own display.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
shared="$here/../readme-screenshots"

(cd "$repo" && npm run compile >/dev/null)
mkdir -p "$shared/.work"
# Lists the windows, to photograph only the test VS Code's (built once)
[ -x "$shared/.work/winlist" ] || swiftc -O "$shared/winlist.swift" -o "$shared/.work/winlist"
[ -n "$SCENES" ] || rm -rf "$shared/.work/manual-png"
# The manual's own sources and the README's, in one folder: the one open in the test VS Code
sources="$shared/.work/manual/sources"
rm -rf "$sources"
mkdir -p "$sources"
cp "$shared"/sources/* "$here"/sources/* "$sources"
SOURCES="$sources" SUITE="$here/suite.js" node "$shared/launch.js" 2>&1 | grep -E '^(shot|scene failed|command failed)' || true
python3 "$here/crop.py"
