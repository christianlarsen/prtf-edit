# Manual screenshots

Makes the screenshots of the manual (`manual/public/screenshots`) from the extension as it is in
`src/`, so they can be made again whenever the tree, the preview or a command changes. The
extension runs in a test VS Code; each scene opens a source, selects something, opens its preview
or a menu, and the test VS Code's window is photographed with macOS's `screencapture`, then cropped.

It shares the test VS Code's starter, look and working folder with
[the README's screenshots](../readme-screenshots/README.md): what it needs is listed there.

## Running it

From the repository's root:

```sh
scripts/manual-screenshots/make.sh                                   # all of them (about 4 minutes)
SCENES=ui-tree,ui-edit-field scripts/manual-screenshots/make.sh      # only those
OUT=/tmp/shots scripts/manual-screenshots/make.sh                    # elsewhere, to compare first
```

From a terminal inside VS Code, put `env -u ELECTRON_RUN_AS_NODE` before it.

While it runs, don't use the computer: a click elsewhere closes the menu being photographed. And
**keep the mouse pointer on the Mac's own display**, where VS Code opens the window: an external
display that isn't retina gives half the detail.

## Scenes

Each screenshot is a scene of `scenes.json`, named as its file in the manual:

- `file`: the source (`demo-invoice.prtf` if not given), from `sources/` here or the README's.
- `record`, `element`: what's selected in the tree. An element is given by how its name starts; a
  constant's name is its text, with the opening quote (`'TOTAL DUE`).
- `cursorLine`: the source line at the top of the editor (the record's, if not given).
- `preview`: opens the record's preview, with `sourceShare` (the source's share of the width, 0 to
  1), `zoom`, `pageSetup` and `programValues`. `messages` are sent to it as if its buttons were
  clicked, and `select` clicks a field or constant.
- What's left open for the picture: `command` (without `prtf-edit.`; `await` when it returns at
  once), `editAttribute` (a keyword's own list), `action` (the Actions menu of an element, or of the
  record with `true`), `open` (a message to the preview), `shapes` (Boxes and Lines), `shape` (the
  first `BOX` or `LINE`), `panel` (a VS Code command).
- `crop`: left, top, right, bottom, as fractions of the window.

The sources are invented examples: never use a real one (customers, libraries, programs), since the
screenshots are published with the manual.
