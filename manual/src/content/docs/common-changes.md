---
title: Common Changes
description: The usual changes to a report, step by step.
---

Most changes to a report are small. These are the usual ones, with the guide that explains each in full.

## Move a field or a text

Open the record's preview and drag it. In a record placed with `SPACEB` or `SPACEA`, what comes after it in the record moves along with it. See [Position and Spacing](/prtf-edit/guides/spacing/).

## Add a column to a detail line

A column usually needs a heading in one record and a field in another.

1. Open the preview of the detail record. Click **+ Field**, then the place where it starts, and answer its name, type and size.
2. If it's an amount, select it and choose **⋮ Actions → Attributes... → EDTCDE** to give it an edit code.
3. In **Overlay**, choose the headings record. It appears dimmed over the detail line.
4. Double-click the headings to switch to them. Click **+ Constant**, then the place above the new field, and type the heading.
5. To make the heading as wide as the field, use [Fill to Width of...](/prtf-edit/guides/constants/#fill-to-the-width-of-something-else).

Your program has to give the new field a value, so compile it again too.

## Make an amount bigger

1. Select the field and choose **⋮ Actions → Edit Field... → Size**.
2. Type the new size, such as `13,2`, and choose **Apply changes**.
3. Check on the page that it doesn't run into what follows it.

## Change a heading

Select the text and choose **⋮ Actions → Edit Text...**. A long text is split over several source lines for you.

## Push the totals down

Open the preview of the totals record. Its spacing is listed beside the page, under **Record keywords**. Click `SKIPB(56)`, for example, and type another line. If the record has no spacing keyword, choose **⋮ Actions → Spacing...** with nothing selected.

## Print something only sometimes

Select it and choose **⋮ Actions → Indicators...**. Type the indicator: `51` to print it when 51 is on, `N51` when it's off. Then tick **Indicators** above the page to see it both ways. See [Indicators](/prtf-edit/guides/indicators/).

## See the whole report

Tick **Compose sequence** and list the records in the order your program prints them. See [Compose sequence](/prtf-edit/guides/several-records/#compose-sequence).
