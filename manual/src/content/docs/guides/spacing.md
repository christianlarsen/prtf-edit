---
title: Position and Spacing
description: The two ways a record places what it prints, what dragging changes in each, and how to go from one to the other.
---

A record places its fields and constants in one of two ways, and DDS doesn't allow both in the same record.

| | By line | By spacing |
|---|---|---|
| **The line comes from** | A line number, in positions 39 to 41 | `SKIPB`, `SPACEB`, `SPACEA` and `SKIPA` |
| **It prints** | Always on the same lines of the page | After whatever printed before it |
| **Usual for** | Headers, forms | Detail lines, totals |

A third way, only for AFPDS, places things in inches or centimeters. See [`POSITION`](/prtf-edit/guides/afpds/#fields-placed-with-position).

## The four keywords

| Keyword | Does |
|---|---|
| `SKIPB(n)` | Goes to line *n* before printing |
| `SPACEB(n)` | Goes down *n* lines before printing |
| `SPACEA(n)` | Goes down *n* lines after printing |
| `SKIPA(n)` | Goes to line *n* after printing |

They can be on a field or constant, on a record, and `SKIPB` and `SKIPA` also on the file, for every record. *n* goes from 1 to 255.

The file's `SKIPB` and `SKIPA` are listed above the page, but the preview doesn't move the records with them. It shows how each record places its own content.

## Change the spacing

- **A field or constant**: select it on the page, then **⋮ Actions → Spacing...**
- **A record**: right-click it in the tree and choose **Edit Spacing...**, or use **⋮ Actions** with nothing selected.
- **The file**: right-click *File* in the tree and choose **Edit Spacing...**

![The four spacing keywords of the record TOTAL, with SKIPB(56) set](/prtf-edit/screenshots/ui-spacing.png)

Choose the keyword and type its value. Leave it empty to remove it. If the keyword is already set, it's quicker to click its button beside the page.

## What dragging changes

**In a record placed by line**, dragging changes the line and position of what you drag, and nothing else.

**In a record placed by spacing**:

- Sideways changes only its position.
- Up or down changes its `SPACEB`. What comes after it in the record moves with it, since it's placed from there.
- Above the element before it, the two swap places in the source. Each drag passes one element, so drag again to go further up.
- If it has a `SKIPB` of its own, only its position changes. Change the `SKIPB` to change its line.

## Go from line numbers to spacing

`CRTPRTF` rejects a record that has both, and the **Problems** panel shows it. PRTF-edit helps to change the whole record in one step:

1. Select any field of the record and choose **⋮ Actions → Spacing... → SKIPB**. It proposes the line the field is on now.
2. It says how many others still have a line number. Choose **Convert whole record**.

Each one gets a `SKIPB` with its own line, and everything stays where it was. **Just this item** changes only that one, and leaves the record mixed until you change the rest.

`SPACEB`, `SPACEA` and `SKIPA` can't be set, on the record or on a field, while other fields of the record have a line number. A message says so.
