---
title: Bar Codes and Images
description: How the preview shows bar codes, images, page segments and overlays.
---

The preview shows bar codes and images where they print, to check that they fit. Their keywords are changed in the source.

## Bar codes

A field with `BARCODE` is drawn as its bar code, with its top left corner at the field's place.

![A label with a CODE128, an EAN13, a QR code, a Data Matrix and a PDF417](/prtf-edit/screenshots/afpds-barcodes.png)

- **Linear codes** (`CODE128`, `CODE3OF9`, `EAN13`, `INTERL2OF5`...) are drawn as bars, with their text below (`*HRI`), above (`*HRITOP`) or without it (`*NOHRI`).
- **`QRCODE`, `DATAMATRIX`, `PDF417` and `MAXICODE`** have the look of the real symbol. The pattern isn't the real one, since it depends on the data: don't try to scan it.
- **Postal codes**, such as `POSTNET`, are drawn too.
- `*VRT` turns it, to the left of its place.

### Its size

The size is the one in the source: the height, `*SWIDTH`, `*WIDTH`, the QR code's version, the Data Matrix's rows and columns. What the source doesn't say is taken from what a printer usually does, and the bar code is drawn **faded**: its real size may be different. Give the size in the source if the space is tight.

A `QRCODE` without the modifier `X'02'` is marked, because it may not print.

## Images, page segments and overlays

`AFPRSC`, `PAGSEG` and `OVERLAY` show as a box with the type, the name and the size. The picture itself isn't in the source, so it can't be shown.

![An image with its size, and a page segment and an overlay of unknown size](/prtf-edit/screenshots/afpds-images.png)

- With `*SIZE`, the box has that size.
- Without it, and always for `OVERLAY`, the size isn't known. The box is marked *size unknown* and has a standard size: only its top left corner is real.

If the place or size is a program field, it's drawn with its [program value](/prtf-edit/guides/afpds/#values-the-program-sets).

Hover a box to read its keyword, and click it to go to it in the source.
