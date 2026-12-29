---
title: Install
description: How to install PRTF-edit, and what it needs.
---

## Install the extension

1. Open the **Extensions** view (`Ctrl+Shift+X`, or `Cmd+Shift+X` on a Mac).
2. Search for **PRTF-edit**.
3. Click **Install**.

You can also install it from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.prtf-edit). Editors that take their extensions from [Open VSX](https://open-vsx.org/), such as VSCodium or Cursor, find it there.

It needs Visual Studio Code **1.75** or later.

## The dds.prtf language

PRTF-edit works on files whose language is `dds.prtf`. That language comes from another extension, **IBM i Languages**, which is installed along with [Code for i](https://marketplace.visualstudio.com/items?itemName=HalcyonTechLtd.code-for-ibmi) and also colors the source.

If you don't use Code for i, install [IBM i Languages](https://marketplace.visualstudio.com/items?itemName=barrettotte.ibmi-languages) on its own.

:::tip
If the tree says *Open a PRTF source member* while a printer file is open, look at the language in the bottom right corner of VS Code. If it isn't **PRTF**, click it and choose PRTF.
:::

## Do I need a connection to an IBM i?

No. You can edit a local source with no connection. With Code for i connected to a system, PRTF-edit can also:

- Open and save source members where they are.
- [Resolve referenced fields](/prtf-edit/guides/referenced-fields/) from the database.
- [Read the page setup](/prtf-edit/guides/page-setup/#read-it-from-the-ibm-i) from a printer file already created.
- [Read the decimal format and the date separator](/prtf-edit/guides/configuration/) of the system.

## Next step

Open your first printer file with the [Quick Start](/prtf-edit/quickstart/).
