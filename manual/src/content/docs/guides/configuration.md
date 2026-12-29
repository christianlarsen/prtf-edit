---
title: Configuration
description: Decimal format, date separator, spacing arrows and which keywords the preview lists.
---

Click **⚙ Configuration** in the preview, or run **Configure Preview...** from the Command Palette. Every change is saved at once, for all your sources. In [Focus](/prtf-edit/guides/page-preview/#the-toolbar) the button is off: leave Focus first.

![The Configuration panel](/prtf-edit/screenshots/ui-configuration.png)

## Decimal format

How edited numbers show: `1,000.00` (US) or `1.000,00` (European). Only the preview changes. When the report prints, the IBM i uses its own.

**Fetch from IBM i** takes it from the system you're connected to with Code for i (`QDECFMT`). **Reset to Default** goes back to US.

## Date separator

`/` (US) or `-` (European), for `DATE` and the edit codes `W` and `Y`. **Fetch from IBM i** reads `QDATSEP`.

## Spacing indicator

An arrow marks what has [spacing keywords](/prtf-edit/guides/spacing/) of its own. It shows when you hover the field or constant. Tick **Always show the spacing indicator** to see all of them at once.

## Keywords

Which [keywords the preview lists as buttons](/prtf-edit/guides/page-preview/#keywords-as-buttons): the file's, the record's, and those of the selected field or constant.

## Kept for each source

The [page setup](/prtf-edit/guides/page-setup/) and the [program values](/prtf-edit/guides/afpds/#values-the-program-sets) aren't here, since each source has its own.
