---
title: Quick Start
description: Open a printer file, see its page and move your first field.
---

## 1. Open a printer file

Open a DDS printer file source in VS Code: a `.prtf` file, or a source member through Code for i.

## 2. Open the structure tree

Click the **PRTF Structure** icon in the Activity Bar, the hexagon with *PRT* in it. The tree lists the file, its records, and the fields and constants of each record.

![The structure tree, with the record TOTAL open and its field TOTDUE selected](/prtf-edit/screenshots/ui-tree.png)

Click any element to jump to its line in the source. Right-click it for what you can do with it.

## 3. See a record's page

Click the preview icon beside a record in the tree, or **Preview (PRTF-edit)** above the record in the source.

![The Preview (PRTF-edit) link above the record INVHDR in the source](/prtf-edit/screenshots/ui-codelens.png)

The record opens beside the source, drawn on its page:

![The structure tree, the source and the page preview of an invoice header](/prtf-edit/screenshots/overview.png)

- `O` stands for a character of a character field, and `6` for a digit of a numeric field.
- An edited number shows the widest it can print, such as `9,999,999.99-`.

If the page looks too big, click **🔍 Fit to Screen**, or type a percentage in **Zoom**.

## 4. Move something

Drag a field or a constant to another place on the page. The source changes as you drop it, and `Ctrl+Z` (`Cmd+Z`) in the source editor undoes it.

## 5. Change something

Click a field to select it, then click **⋮ Actions**, or right-click the field. The menu lists what you can do with it, and what it has set now.

![The Actions menu of the field CUSTNO](/prtf-edit/screenshots/ui-actions-field.png)

## 6. Save and compile

Save the source and create the printer file as you always do, with `CRTPRTF`. PRTF-edit changes only the source.

## Where to next

- [Common Changes](/prtf-edit/common-changes/): the usual requests, step by step.
- [Page Preview](/prtf-edit/guides/page-preview/): everything the page shows and does.
- [Several Records at Once](/prtf-edit/guides/several-records/): see the whole report, not one record.
