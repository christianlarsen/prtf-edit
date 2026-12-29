---
title: Indicators
description: Condition fields, constants and keywords, and see the page with indicators on or off.
---

## See the page with an indicator on

The preview starts with every indicator off. Tick **Indicators** above the page to turn them on one by one: there's a button for each indicator the record uses.

![The invoice header with indicator 50 on: it prints DUPLICATE COPY instead of ORIGINAL](/prtf-edit/screenshots/preview-indicators.png)

The page shows what prints with those indicators: fields, constants and keywords. A conditioned `SPACEB`, for example, moves everything after it.

The checkbox is there only when the record uses indicators. Turning them on changes only the preview, not the source.

## Set a condition

Choose **Indicators...** in the tree's right-click menu, or in **⋮ Actions**. You can condition a field, a constant or a single keyword. For a keyword, right-click it in the tree, under its element's **Attributes**.

If it has no condition yet, it asks for the indicators:

- `51`: when 51 is on.
- `N51`: when 51 is off.

Type one at a time, up to 9. All of them have to be met. Leave the box empty to finish.

## Change a condition

If it already has one, the menu lists it:

![The indicators of the constant DUPLICATE COPY: 50, with buttons to modify or remove it](/prtf-edit/screenshots/ui-indicators.png)

- Choose a condition, or its pencil, to add, change or remove its indicators.
- The bin removes the whole condition.
- **Add OR condition...** adds an alternative: it prints when either is met. There can be up to 9.

Conditions of more than three indicators, and the alternatives, take several lines in the source. They're written for you, before the element's line, as DDS needs.
