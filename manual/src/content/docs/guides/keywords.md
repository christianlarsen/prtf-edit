---
title: Supported Keywords
description: Which DDS keywords PRTF-edit can change, which it only draws, and which it leaves to you.
---

PRTF-edit never removes or changes a keyword it doesn't know. You can always write any keyword in the source.

## Changed from the menus, and shown on the page

| Keyword | File | Record | Field | Constant |
|---|:---:|:---:|:---:|:---:|
| `SKIPB`, `SKIPA` | ✅ | ✅ | ✅ | ✅ |
| `SPACEB`, `SPACEA` | | ✅ | ✅ | ✅ |
| `HIGHLIGHT`, `FONT` | | ✅ | ✅ | ✅ |
| `COLOR`, `UNDERLINE`, `TEXT` | | | ✅ | ✅ |
| `EDTCDE` | | | ✅ | `PAGNBR` |
| `EDTWRD`, `CHRID` | | | ✅ | |
| `POSITION` | | | ✅ | ✅ |
| `BOX`, `LINE` | | ✅ | | |
| `ENDPAGE` | | ✅ | | |

`ENDPAGE` shows in a [composed sequence](/prtf-edit/guides/several-records/#compose-sequence), and `TEXT` when you hover. `CHRID` has no visible effect. The file's `SKIPB` and `SKIPA` are listed, but don't move the preview.

## Shown on the page, changed in the source

| Keyword | See |
|---|---|
| `BARCODE` | [Bar codes](/prtf-edit/guides/barcodes-images/#bar-codes) |
| `AFPRSC`, `PAGSEG`, `OVERLAY` | [Images, page segments and overlays](/prtf-edit/guides/barcodes-images/#images-page-segments-and-overlays) |
| `DATE`, `TIME`, `PAGNBR` | [Constants](/prtf-edit/guides/constants/) |
| `REF`, `REFFLD` | [Referenced Fields](/prtf-edit/guides/referenced-fields/) |
| `PAGESIZE` | [Page Setup](/prtf-edit/guides/page-setup/#where-its-kept) |

## Not shown

`GDF` graphics aren't drawn. A record that has one shows a warning above the page, and the rest of the record is drawn as usual.

Printer control keywords, such as `LPI`, `CPI`, `DRAWER`, `DUPLEX`, `OUTBIN`, `PRTQLTY`, `CHRSIZ`, `CDEFNT`, `FNTCHRSET` or `FONTNAME`, are listed in the tree but don't change the page.
