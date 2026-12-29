---
title: Page Preview
description: What the page shows, and how to move, add and change things on it.
---

The preview draws one record on its page. Open it from the record's icon in the [tree](/prtf-edit/guides/structure-tree/), or from **Preview (PRTF-edit)** above the record in the source.

![The preview of the record TOTAL beside its source, with the field TOTDUE selected in both](/prtf-edit/screenshots/preview-selection.png)

The page follows the source as you type. It stays on the record you opened, wherever the cursor goes: click another record in the tree to change it.

## What it shows

| On the page | Is |
|---|---|
| `OOOO` | A character field, one `O` per character |
| `6666` | A numeric field with no editing, one `6` per digit |
| `9,999,999.99-` | A numeric field with `EDTCDE` or `EDTWRD`, as wide as it can print |
| `DD/DD/DD`, `TT:TT:TT` | `DATE` and `TIME` |

- `COLOR`, `HIGHLIGHT` and `UNDERLINE` show as they print. A record's `HIGHLIGHT` applies to everything in it.
- Hover a field for its name and its `TEXT` description.
- Conditioned elements show as if every indicator were off. See [Indicators](/prtf-edit/guides/indicators/).
- The page has the paper's proportions, from its [page setup](/prtf-edit/guides/page-setup/).

[AFPDS](/prtf-edit/guides/afpds/) boxes, lines, fonts, [bar codes and images](/prtf-edit/guides/barcodes-images/) are drawn too.

## The toolbar

![The preview's toolbar with a field selected: its name, size and position, and its keywords as buttons](/prtf-edit/screenshots/preview-toolbar.png)

| Button | Does |
|---|---|
| **🗖 Focus** | Hides the source, to give the page all the room. The tree stays. Click it again (**🗗 Show code**) to go back |
| **⚙ Configuration** | Opens the [configuration](/prtf-edit/guides/configuration/) |
| **📄 Page setup...** | Sets the [page](/prtf-edit/guides/page-setup/): size, overflow line, LPI, CPI, device type |
| **Overlay**, **🔁 Repeat**, **Compose sequence** | Show [several records at once](/prtf-edit/guides/several-records/) |
| **+ Field**, **+ Constant** | Add one where you click |
| **📏 Ruler** | Shows line and position numbers around the page |
| **🔍 Fit to Screen** | Scales the whole page into view |
| **🔎 Zoom** | Sets the scale, from 5 to 200%. It turns Fit to Screen off |
| **⋮ Actions** | What you can do with the selection, or with the record |
| **Indicators** | Turns [indicators](/prtf-edit/guides/indicators/) on and off. Shown only when the record uses any |

![The preview with the ruler on](/prtf-edit/screenshots/preview-ruler.png)

## Select

Click a field or constant. Its name, size and position appear above the page, such as `TOTDUE (13,2) — Pos= 59, 79`, and the source and the tree go to it. Click an empty part of the page to clear the selection.

If several elements share the same place, for example each with its own indicator, the cell shows a dashed outline when you hover it. Click it again to go through them; the selection is green instead of blue.

## Move

Drag a field or constant to its new place. Press `Esc` before letting go to cancel.

What changes in the source depends on how the record places things: its line and position, or its `SPACEB`. See [Position and Spacing](/prtf-edit/guides/spacing/#what-dragging-changes).

Two cases can't be dragged: elements placed with [`POSITION`](/prtf-edit/guides/afpds/#move-something-placed-with-position), and everything in a composed sequence.

## Add a field or a constant

1. Click **+ Field** or **+ Constant**.
2. Click the place on the page where it starts. `Esc` cancels.
3. Answer what it asks: the text, for a constant; the name, type and size, for a field.

It's added following the record's own way of placing things. In a record placed by spacing it goes in its place among the others, which keep their lines.

## Actions

**⋮ Actions**, or a right-click on the page, lists what you can do with the selected element. Each entry shows what's set now.

![The Actions menu of the field CUSTNO](/prtf-edit/screenshots/ui-actions-field.png)

With nothing selected, or on an empty part of the page, the menu is the record's:

![The Actions menu of the record TOTAL](/prtf-edit/screenshots/ui-actions-record.png)

## Keywords as buttons

The keywords PRTF-edit can change are listed around the page:

- **File keywords**, above the page: the file's `SKIPB` and `SKIPA`.
- **Record keywords**, beside it: the record's spacing and attributes.
- **Field keywords**, in the toolbar: those of the selected field or constant.

Click one to change it. It's blue when it applies, and plain when its indicators aren't met. Removing a keyword that has no value, such as `HIGHLIGHT`, asks first.

You can hide any of the three levels in the [configuration](/prtf-edit/guides/configuration/#keywords).

## Spacing arrows

A field or constant with spacing keywords of its own shows an arrow when you hover it: `↑` spacing before it, `↓` after it, `↕` both. The configuration can keep the arrows always visible.
