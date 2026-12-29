---
title: Page Setup
description: Set the page a printer file prints on, or read it from the IBM i.
---

The page's size isn't normally in the source. It's in the printer file, set with `CRTPRTF` or `CHGPRTF`. **📄 Page setup...** tells the preview what it is. The toolbar shows it in one line, such as `*SCS · 66 x 132 · Overflow 60 · 6 LPI · 10 CPI · *INCH`.

![The Page setup menu](/prtf-edit/screenshots/ui-page-setup.png)

| Value | On `CRTPRTF` | Changes in the preview |
|---|---|---|
| **Device type** | `DEVTYPE` | With `*AFPDS`, `*AFPDSLINE` or `*IPDS`, the page is drawn with [fonts](/prtf-edit/guides/attributes/#font) |
| **Page length** | `PAGESIZE` | How many lines the page has, up to 255 |
| **Page width** | `PAGESIZE` | How many positions, up to 255 |
| **Overflow line** | `OVRFLW` | Where a [composed sequence](/prtf-edit/guides/several-records/#compose-sequence) goes to the next page |
| **Lines per inch** | `LPI` | The height of a line |
| **Characters per inch** | `CPI` | The width of a character |
| **Unit of measure** | `UOM` | The unit of `BOX`, `LINE`, `POSITION`...: `*INCH` or `*CM` |

Choose a value to change it. The menu comes back after each change; press `Esc` to close it.

At 9 or 12 lines per inch, lines are drawn a little taller than they print, so they can be read.

## Where it's kept

The page setup is saved for each source, in VS Code. The source isn't changed, and neither is the printer file on the IBM i. A colleague opening the same source has their own.

Until you save one, the toolbar says *(default)*: the size in the source's `PAGESIZE`, if it has one, or else the size that fits everything in it, at least 66 × 132. The rest is `*SCS`, 6 LPI, 10 CPI and `*INCH`.

**Reset to default** forgets what was saved.

## Read it from the IBM i

With a connection through Code for i, the menu has **Read from IBM i**. It looks for a printer file with the source's name, first in the member's library and then in the library list, and takes its page from it.

If the file was created with its page in inches or centimeters, it's converted to lines and positions at the file's own LPI and CPI.
