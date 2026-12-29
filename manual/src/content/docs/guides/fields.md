---
title: Fields
description: Add a field, change its name, type and size, and copy or delete it.
---

## Add a field

In the [preview](/prtf-edit/guides/page-preview/), click **+ Field** and then the place on the page where it starts. It asks for:

1. **Name**: up to 10 characters, not used by another field of the record.
2. **Type**: character (`A`), numeric (`S`), date (`L`), time (`T`) or timestamp (`Z`).
3. **Size**: the length, and for a numeric field also the decimals, such as `11,2`. Dates, times and timestamps have no size to give.

A character field can have up to 32,767 characters, and a numeric one up to 63 digits.

## Edit a field

Right-click the field in the tree and choose **Edit Field...**, or select it on the page and use **⋮ Actions**.

![The Edit Field menu of TOTDUE: name, type and size](/prtf-edit/screenshots/ui-edit-field.png)

Choose what to change, one at a time. Nothing is written until you choose **Apply changes**, and `Esc` leaves the field as it was.

Changing the type keeps the size valid: a numeric field that becomes a character one loses its decimals, for example. The menu says what it adjusted. If the field has a keyword that isn't valid with its new type, such as `EDTCDE` on a character field, a message tells you to remove it.

What follows the field with a relative position (`+2`) moves with its new length. What has a fixed position doesn't, so check it on the page.

For a [referenced field](/prtf-edit/guides/referenced-fields/) only the name can be changed here, since its type and size come from another field.

## Move a field

Drag it on the page. See [Position and Spacing](/prtf-edit/guides/spacing/#what-dragging-changes).

## Copy a field

**Copy...** copies the field with its keywords and indicators. It asks for the record to copy it into, if there's more than one, and for the copy's name.

If the field has spacing keywords, it also asks whether to copy them. They say where the field goes after what's before it, which may be something else in the new place. The copy goes at the end of the record: drag it where you want it.

## Delete a field

**Delete** removes the field with all its keywords, without asking. `Ctrl+Z` (`Cmd+Z`) in the source editor brings it back.

In a record placed by spacing, deleting a field can move up what follows it. PRTF-edit then asks first, and offers to **Anchor to current row**: it gives the next element a `SKIPB` with the line it's on now, so nothing moves.

## More

- [Attributes and Edit Codes](/prtf-edit/guides/attributes/): color, font, edit codes and edit words.
- [Indicators](/prtf-edit/guides/indicators/): print it only sometimes.
