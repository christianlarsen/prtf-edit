---
title: Several Records at Once
description: Overlay another record to line things up, or compose the whole report with its page breaks.
---

A report prints several records, one after another. There are two ways to see them together: **Overlay**, to edit one record against another, and **Compose sequence**, to see the whole report.

## Overlay

Choose a record in **Overlay**. It shows dimmed with the one you're editing, placed as they'd print together. The one defined first in the source goes first.

![The record DETAIL with the headings record COLHDR dimmed above it](/prtf-edit/screenshots/preview-overlay.png)

Use it to line up a heading with its column, or a total with the amounts above it.

- **Switch to the other record**: double-click the page anywhere from the overlay's first line down. It becomes the record you're editing, and the one you left becomes the overlay. Double-click again to go back.
- **🔁 Repeat** repeats the overlay down the whole page. It helps when the record you're editing prints much lower, such as totals at line 56 under detail lines.
- The overlay's boxes and lines show too, so you can place fields on their form. See [AFPDS](/prtf-edit/guides/afpds/).

The overlay can't be edited, and it always shows with its indicators off.

## Compose sequence

Tick **Compose sequence** to print several records one after another, as the program would.

![An invoice composed of its header, column headings, 12 detail lines and the totals](/prtf-edit/screenshots/preview-compose.png)

1. Choose a record in the first row.
2. Type how many times it prints.
3. Click **+ Row** for the next record. **×** removes a row.

A new page starts in two cases:

- The next record would go past the **overflow line** of the [page setup](/prtf-edit/guides/page-setup/). A record is never split between two pages.
- A record with `ENDPAGE` has printed.

Tick **repeat per page** on a heading to print it again at the top of every later page.

**Indicators** works here too, with the indicators of all the records in the sequence.

:::note
A composed sequence is for looking, not for editing: nothing can be moved or changed. Clicking something still takes you to its line in the source. Untick **Compose sequence** to go back to editing.
:::
