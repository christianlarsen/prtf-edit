---
title: Records
description: Add, rename, copy and delete records, and change their attributes and spacing.
---

Right-click a record in the [tree](/prtf-edit/guides/structure-tree/). In the [preview](/prtf-edit/guides/page-preview/), the same actions are in **⋮ Actions** when nothing is selected, except adding a record.

![The Actions menu of the record TOTAL](/prtf-edit/screenshots/ui-actions-record.png)

## Add a record

Click **+** beside *Records* in the tree, or right-click a record and choose **New Record...**. Type its name: up to 10 characters, not used by another record.

![Adding a record: it asks for the new record's name](/prtf-edit/screenshots/ui-new-record.png)

It's added, empty, at the end of the source. Open its preview to put fields and constants in it.

## Rename, copy, delete

- **Rename Record...** changes the name in the source. Change it in your programs too.
- **Copy Record...** asks for a name and adds the copy, with everything in it, at the end of the source.
- **Delete Record** asks first, saying how many fields and constants go with it.

## Attributes

**Edit Attributes...** sets the record's own keywords:

| Keyword | Does |
|---|---|
| `HIGHLIGHT` | Prints the whole record in bold |
| `ENDPAGE` | Ends the page after the record prints. You can see it in a [composed sequence](/prtf-edit/guides/several-records/#compose-sequence) |
| `FONT` | The font of every field and constant without one of its own. See [Font](/prtf-edit/guides/attributes/#font) |

## Spacing

**Edit Spacing...** sets the record's `SKIPB`, `SPACEB`, `SPACEA` and `SKIPA`. See [Position and Spacing](/prtf-edit/guides/spacing/).

## Boxes and lines

**Boxes and Lines...**, in the preview's Actions menu, adds and changes the record's `BOX` and `LINE` keywords. See [AFPDS](/prtf-edit/guides/afpds/#boxes-and-lines).
