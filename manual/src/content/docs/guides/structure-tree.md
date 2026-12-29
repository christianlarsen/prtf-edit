---
title: Structure Tree
description: The file, its records, fields and constants, and what you can do with each from the right-click menu.
---

The **PRTF Structure** view, in the Activity Bar, shows what the source defines. It updates as you type.

![The structure tree, with the record TOTAL open and its field TOTDUE selected](/prtf-edit/screenshots/ui-tree.png)

- **File**: the source's name, with its file-level keywords inside.
- **Records**: each record, with its **Attributes** (its keywords) and its **Fields and Constants**.
- A field or constant that has keywords or indicators opens to show them.

Beside each element there's a short summary:

| In the tree | Means |
|---|---|
| `TOTDUE (13,2)S [59,79]` | Numeric field, 13 digits with 2 decimals, at line 59, position 79 |
| `'PAID' [61,62]` | Constant at line 61, position 62 |
| `POSITION(1.15 4.60)` | Placed with [`POSITION`](/prtf-edit/guides/afpds/), not with a line and position |
| `(Ref)` / `(Ref, not resolved)` | [Referenced field](/prtf-edit/guides/referenced-fields/) |
| `(P2S)` | Program-to-system field: it holds a value for a keyword and doesn't print |

Hover something conditioned to read its condition, such as *Active when: 51 AND NOT 61*.

## Getting around

- **Click** an element to go to its line in the source. If the preview is open, it shows that record and selects the element.
- Click the **arrow** beside it to open or close it.
- **Collapse to Records**, in the view's title bar, folds everything back to the list of records.

Selecting something on the page selects it in the tree too.

## Right-click menus

| On | You can |
|---|---|
| **File** | Edit Spacing (`SKIPB`, `SKIPA`) |
| **Record** | Edit Attributes, Edit Spacing, New Record, Rename, Copy, Delete |
| **Field** | Edit Field, Edit Attributes, Indicators, Rename, Copy, Delete, and Resolve Referenced Field when it's pending |
| **Constant** | Edit Text, Fill to Width of, Edit Attributes, Indicators, Copy, Delete |
| **A keyword** | Indicators |

Three actions also have a button on the row itself: **preview** on a record, **+** on *Records* to add one, and **resolve** on a pending referenced field.

To add a field or a constant, use the [page preview](/prtf-edit/guides/page-preview/#add-a-field-or-a-constant), where you choose its place.

## Errors before you compile

`CRTPRTF` rejects a record that mixes line numbers with `SPACEA`, `SPACEB`, `SKIPA` or `SKIPB`. PRTF-edit marks it in the source and lists it in the **Problems** panel, with the same message numbers the compiler gives (`CPD5238`, `CPD7826`, `CPD7860`).

![The Problems panel, listing a record that mixes line numbers with SPACEB](/prtf-edit/screenshots/ui-problems.png)

See [Position and Spacing](/prtf-edit/guides/spacing/) for how to fix it. It's the only check PRTF-edit makes: the compiler finds the rest.
