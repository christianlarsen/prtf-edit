# README screenshots

Makes the screenshots of the README (`assets/screenshots`) from the extension as it is in `src/`,
so they can be made again whenever the tree or the preview changes. The extension runs in a test
VS Code, each scene opens a source, selects a record in the tree and opens its preview, and the
test VS Code's window is photographed with macOS's `screencapture`, then cropped.

## Running it

From the repository's root:

```sh
scripts/readme-screenshots/make.sh                       # all of them
SCENES=overview scripts/readme-screenshots/make.sh       # only those
OUT=/tmp/shots scripts/readme-screenshots/make.sh        # elsewhere, to compare first
```

It compiles the extension first. The test VS Code is downloaded to `.vscode-test/` the first time.

While it runs (a minute or two), don't use the computer:

- **Keep the mouse pointer on the Mac's own display.** VS Code opens the window on the display
  the pointer is on, and an external display that isn't retina gives half the detail and crops
  that don't fit.
- A click elsewhere could move the focus away from what's being photographed.

## What it needs

- macOS: `screencapture`, and `swiftc` (Xcode Command Line Tools) for `winlist.swift`, which finds
  the test VS Code's window. The app the script is run from (Terminal, VS Code...) needs
  **Screen Recording** permission (System Settings → Privacy & Security), or the pictures are empty.
- Python 3 with Pillow: `pip3 install pillow`.
- The first run installs the IBM i Languages extension in the test VS Code (it colors the DDS
  source and gives it the `dds.prtf` language), so it needs internet once.

## Scenes

Each screenshot is a scene of `scenes.json`, named as its file in `assets/screenshots`:

- `file`: the source, in `sources/` (`demo-invoice.prtf` if not given).
- `record`: the record selected in the tree and previewed.
- `cursorLine`: the source line the cursor is put on, at the top of the editor.
- `sourceShare`: the share of the editor area the source gets (0 to 1); the preview gets the rest.
- `zoom`: the preview's zoom, in percent, as typed in its Zoom box.
- `crop`: left, top, right, bottom, as fractions of the window, to keep only that part.

The sources in `sources/` are invented examples: never use a real one (customers, libraries,
programs), since the screenshots are published with the README. The look comes from
`settings.json` (Monokai theme).

`.work/` keeps the test VS Code's profile, its extensions and the captures: it isn't committed.
