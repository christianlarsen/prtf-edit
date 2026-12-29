---
title: Referenced Fields
description: Fields that take their definition from another field, and how to resolve them.
---

A field with `R` in position 29 takes its type, length and decimals from another field. That field is named with `REFFLD`, or has the same name, and its file is in `REFFLD` or in the file's `REF`.

Its real length isn't in the source, so the preview can't know it at first. Until it's **resolved**, the page shows the field as a single marked character, and what follows it with `+n` isn't in its final place.

![A record with three referenced fields pending: in the tree, and in the preview's toolbar](/prtf-edit/screenshots/preview-referenced.png)

## Resolve them

- **All at once**: click **⚠ 3 referenced fields pending**, in the preview or in the status bar. You can also run **PRTF: Resolve All Referenced Fields** from the Command Palette.
- **Only one**: click its cloud icon in the tree, or choose **Resolve Referenced Field** in its menu.

Once resolved, the field takes its real width, and what follows it moves to its place.

## Where it looks

- **In the same source**, when `REFFLD` says `*SRC`, or neither `REFFLD` nor `REF` names a file. The field referred to has to be before it.
- **In the IBM i's database**, when a file is named. This needs a connection through Code for i. Without a library, or with `*LIBL`, it looks in the current library and then in your library list, in order.

If a field can't be found, a message says where it was looked for. The usual reason is a library missing from the library list in Code for i.

## What the source changes

A referenced field can change part of what it takes, and PRTF-edit applies it on top:

| In the length | Means |
|---|---|
| *(blank)* | The length of the field it refers to |
| `+2` | Two more |
| `-2` | Two fewer |
| `12` | 12, whatever the other says |

If the source gives everything itself, there's nothing to resolve, and the preview says *referenced, defined here*.

What's resolved is kept while the source is open. The next time you open it, resolve it again: the database may have changed.
