---
title: Help and Support
description: What to check when something isn't as expected, and where to ask.
---

## If something isn't as expected

**The tree is empty.** The file's language has to be PRTF. See [The dds.prtf language](/prtf-edit/install/#the-ddsprtf-language).

**The page has the wrong size, or lines fall in the wrong place.** The page size isn't in the source unless it has `PAGESIZE`: it's set when the printer file is created. Give it in the [page setup](/prtf-edit/guides/page-setup/).

**A field is a single marked character.** It's a referenced field whose length isn't known yet. See [Referenced Fields](/prtf-edit/guides/referenced-fields/).

**A field or constant isn't on the page.** It may be conditioned on an indicator, or be a program-to-system field (usage `P`), which never prints. See [Indicators](/prtf-edit/guides/indicators/#see-the-page-with-an-indicator-on).

**A yellow warning says a keyword isn't supported.** The preview can't draw it, but it stays untouched in the source. See [Supported Keywords](/prtf-edit/guides/keywords/).

**The change can't be made.** If the message says the document may be read-only, check whether the member was opened for browsing, or is locked.

## Reporting a problem

[Open an issue on GitHub](https://github.com/christianlarsen/prtf-edit/issues) with:

- The PRTF-edit version, shown in the **Extensions** view.
- A short piece of DDS that shows the problem, without your company's data.
- What you expected, and what happened. If you can, compare it with what the spooled file really prints.

Ideas and requests are welcome in the same place.

## Version history

Every version's changes are in the [changelog](https://github.com/christianlarsen/prtf-edit/blob/main/CHANGELOG.md).

## Enjoying PRTF-edit?

A [rating on the Marketplace](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.prtf-edit&ssr=false#review-details) takes a few seconds and helps other IBM i developers find it.
