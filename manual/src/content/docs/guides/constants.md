---
title: Constants
description: Add and change texts, and pad a heading to the width of its column.
---

A constant is a text in quotes, or one of the values the system gives: `DATE`, `TIME` and `PAGNBR` (the page number).

## Add a constant

In the [preview](/prtf-edit/guides/page-preview/), click **+ Constant**, then the place where it starts, and type the text. It can have up to 500 characters. A long one is written over several source lines, and a quote inside it is doubled, as DDS needs.

`DATE`, `TIME` and `PAGNBR` can't be added this way: what you type is always a text. Write them in the source, and they show on the page.

## Edit the text

Choose **Edit Text...** in the tree's right-click menu, or in **⋮ Actions**. The constant keeps its place, its keywords and its indicators.

![Editing the text of the constant TOTAL DUE:](/prtf-edit/screenshots/ui-edit-text.png)

## Fill to the width of something else

An underlined heading usually has to be as wide as the column below it. **Fill to Width of...** lists every field and constant of the file with the width it prints with, commas and sign included.

![Fill to Width of..., listing the file's fields and constants with their widths](/prtf-edit/screenshots/ui-fill-width.png)

Choose one, and the text gets the blanks it needs on its right. If it's already as wide, nothing changes.

It's done once. If the field changes size later, run it again.

## Copy and delete

**Copy...** and **Delete** work as they do for a [field](/prtf-edit/guides/fields/#copy-a-field), except that a constant has no name to ask for.

## More

- [Attributes](/prtf-edit/guides/attributes/): color, highlight, underline and font. `PAGNBR` can have an edit code too.
- [Indicators](/prtf-edit/guides/indicators/): print it only sometimes.
