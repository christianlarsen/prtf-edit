---
title: Boxes, Lines and Position
description: AFPDS forms with boxes and lines, fields placed in inches or centimeters, and values the program sets.
---

A printer file created with `DEVTYPE(*AFPDS)` can draw boxes and lines, and place each field anywhere on the page. The preview shows them where they print.

![A delivery note: the fields, in their fonts, over the boxes and lines of another record](/prtf-edit/screenshots/afpds-form.png)

Here the boxes are in the record `FORM`, chosen as [Overlay](/prtf-edit/guides/several-records/#overlay), and the fields in `FORMTXT`.

## First, the page setup

Set the **Device type** to `*AFPDS`, so the page is drawn with fonts, and the **Unit of measure** to the one your file is created with (`UOM`): with the wrong one, nothing is in its place. See [Page Setup](/prtf-edit/guides/page-setup/).

## Boxes and lines

With nothing selected, choose **⋮ Actions → Boxes and Lines...**

![The boxes and lines of the record FORM, and the entries to add one](/prtf-edit/screenshots/afpds-boxes.png)

Choose one to edit it, go to it in the source, or delete it. **Add Box...** and **Add Line...** make a new one. Either way you change its values one by one, and then choose **Save** or **Add**:

![The values of a box: its four edges, line width and color](/prtf-edit/screenshots/afpds-edit-box.png)

- **Measures** go from the page's top left corner, in the page setup's unit. They can also be program fields, such as `&TOP`.
- **Line width**: `*NARROW`, `*MEDIUM`, `*WIDE`, or a measure.
- **Color**: a name, or `*RGB` with three percentages. `*RGB 95 95 95` is a very light grey.
- For a line, also its **direction**, and the side its width grows to.

A long keyword is written over several source lines. If it shares its line with other keywords and no longer fits, a message asks you to move those first.

On the page, hover a box or line to read its keyword, and click it to go to it in the source. They can't be dragged.

:::caution
A record with `BOX` or `LINE` needs `POSITION` on all its fields and constants, and can't have spacing keywords. PRTF-edit warns you before adding the first one to a record that isn't like that. The usual solution is to put the boxes in a record of their own.
:::

## Fields placed with POSITION

`POSITION(down across)` places a field by its measures instead of a line and position. The preview draws it at its exact place, in its own [font](/prtf-edit/guides/attributes/#font) and size. The text's baseline is at the *down* measure, as it prints.

A constant placed this way has the name `*NONE`, and its text on the next line:

```text
     A            *NONE
     A                                      'Delivery Note'
     A                                      POSITION(1.15 0.70)
     A                                      FONT(2305 (*POINTSIZE 22))
```

### Move something placed with POSITION

It can't be dragged. Select it, choose **⋮ Actions → Position...**, and type its two measures, such as `1.15 0.70`. The largest is 22.75 inches, or 57.79 centimeters.

## Values the program sets

A measure can be a program field, such as `BOX(&TOP 0.50 &BOTTOM 8.00 *NARROW)`. Its value is known only when the program runs, so the preview uses an example and says so above the page: **📐 Program values: &TOP 1 (example)**.

Click it to give each field the value your program would set:

![The program values of a record: two given, and one still an example](/prtf-edit/screenshots/afpds-program-values.png)

They're saved for the source, in VS Code, and every record using the same field gets them. Leave a value empty to go back to the example.
