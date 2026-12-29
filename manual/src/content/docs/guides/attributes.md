---
title: Attributes and Edit Codes
description: Color, highlight, underline, font, edit codes and edit words.
---

Choose **Edit Attributes...** in the tree's right-click menu, or **⋮ Actions → Attributes...** on the page. The list shows only what the element can have, with its value now.

![The attributes of the field TOTDUE](/prtf-edit/screenshots/ui-attributes.png)

| Keyword | For | Does |
|---|---|---|
| `TEXT` | Fields and constants | Describes it. It doesn't print; the preview shows it when you hover |
| `COLOR` | Fields and constants | Prints it in a color |
| `HIGHLIGHT` | Fields and constants | Prints it in bold |
| `UNDERLINE` | Fields and constants | Underlines it |
| `FONT` | Fields and constants | Prints it in a font |
| `EDTCDE` | Numeric fields and `PAGNBR` | Edits the number: commas, sign, currency symbol |
| `EDTWRD` | Numeric fields | Edits the number with a pattern of your own |
| `CHRID` | Character, date and time fields | Prints it with the job's or file's character set |

Records have fewer. See [Records](/prtf-edit/guides/records/#attributes).

Once an attribute is set, it's quicker to select the element and click the keyword's button above the page.

## Color

![The list of colors for the constant PAID](/prtf-edit/screenshots/ui-colors.png)

Choose one, or **(none)** to remove it. A color written another way in the source, such as `*RGB`, is shown as set, and choosing one from the list replaces it.

## Edit codes

`EDTCDE` lists the codes with what each does:

![The edit codes, each with its commas and sign](/prtf-edit/screenshots/ui-edit-codes.png)

It then asks for an optional second value: `*` to fill the leading zeros with asterisks, or a currency symbol. Leave it empty for none.

The date codes `W` and `Y`, and `Z`, aren't in the list. Write them in the source: `EDTCDE(Y)`. The preview shows `W` and `Y` with their separators.

The decimal point, the commas and the date separator follow the [configuration](/prtf-edit/guides/configuration/).

## Edit words

`EDTWRD` asks for the pattern, without quotes. Each blank is a digit, and any other character prints as it is. For a phone number of 10 digits: `(   )   -    `.

- `0` marks where leading zeros stop being removed.
- `&` begins the part for negative numbers.

It warns you when the blanks don't match the field's digits, but you can go on.

A field can't have both an edit code and an edit word. Setting one when it has the other asks whether to replace it.

## Font

`FONT` asks for what goes inside its parentheses:

- A font identifier: `222`, or `2305 (*POINTSIZE 12)`.
- A graphic font name, or `*VECTOR`.

On a page whose [device type](/prtf-edit/guides/page-setup/) is `*AFPDS`, `*AFPDSLINE` or `*IPDS`, the preview draws each element in its font, or in its record's. On any other device type, only elements placed with `POSITION` are.

![A source with nine constants, each with its FONT, and the page with each one drawn in its typeface and size](/prtf-edit/screenshots/preview-fonts.png)

The typefaces it knows:

| Typeface | Identifiers |
|---|---|
| Sans serif (Helvetica, Arial) | `2304`, `2305` bold, `2306` italic, `2307` bold italic, `20224` bold, `33335`, `34103` |
| Serif (Times New Roman and similar) | `2308`, `2309` bold, `2310` italic, `2311` bold italic, `4407`, `4919`, `4939` bold, `5687`, `5707` bold |
| Monospaced, any size | `416` |
| Monospaced, 10 characters per inch | `11`, `12`, `18` italic, `40` |
| Monospaced, 12 characters per inch | `66`, `85`, `87`, `110` bold, `111` bold |
| Monospaced, 15 and 17 characters per inch | `222`, `252` |

Any other identifier is drawn in the page's font, at its point size.

DDS doesn't allow a graphic font name and `CHRID` on the same field. PRTF-edit stops you from setting one while the other applies, even when the font is the record's.
