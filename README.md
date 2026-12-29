# PRTF-edit

[![Visual Studio Marketplace Version](https://vsmarketplacebadges.dev/version/ChristianLarsen.prtf-edit.svg)](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.prtf-edit)
[![Installs](https://vsmarketplacebadges.dev/installs/ChristianLarsen.prtf-edit.svg)](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.prtf-edit)
[![Rating](https://vsmarketplacebadges.dev/rating-star/ChristianLarsen.prtf-edit.svg)](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.prtf-edit&ssr=false#review-details)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE.md)

**PRTF-edit** turns DDS printer-file editing into a visual, live experience right inside VS Code — see the page you're changing as you change it, instead of guessing until you compile and print.

> 📖 **New here? Start with the [Quick Start](https://christianlarsen.github.io/prtf-edit/quickstart/)**, a few minutes from opening a printer file to moving your first field. Everything else is in the **[full manual](https://christianlarsen.github.io/prtf-edit/)**.

![PRTF-edit: the structure tree, the source and the page-layout preview of an invoice header, side by side](assets/screenshots/overview.png)

---

## Why PRTF-edit?

### STRRLU is gone. Your reports aren't.

Starting with **IBM i 7.6**, IBM has withdrawn the **Report Layout Utility (STRRLU)**, together with Screen Design Aid, from the Application Development ToolSet ([IBM: planning an upgrade to IBM i 7.6](https://www.ibm.com/support/pages/planning-upgrade-ibm-i-76-software)). Your printer files are still there, still compiling, still printing invoices, labels and listings. What's gone is the tool to change them.

And most of the time the change is a small one: move a field, add a column, fix a heading, push a total line down. So how do you do that now?

- **By hand** — counting columns in SEU or a text editor, and compiling and printing to see what you got.
- **RDi** — a full IDE, with a paid licence.
- **PRTF-edit** — free and open source, right inside VS Code.

### What you get

- **The page and its source, side by side and in sync.** Drag a field on the page and the source changes; type in the source and the page redraws.
- **Small changes, safely.** Move, add, copy or delete fields and constants, and change their attributes, spacing and indicators, without remembering DDS column rules.
- **See it print before it prints.** Indicators on and off, `SKIPB`/`SPACEA` flow, edit codes, and several records printed one after another, with page breaks.
- **Connected to your IBM i** through Code for i: your system's decimal format and date separator in the preview.

PRTF-edit doesn't replace your compiler — it closes the gap between writing DDS and seeing the report it produces, so what you preview lines up with what actually prints.

---

## ✨ Features

### 🖨️ Page-layout preview — see it before you print

**Opening it**
  - Click the preview icon on a record in the tree, or the **"Preview (PRTF-edit)"** CodeLens above the record's `A` line in the source (shown next to any other extension's own "Preview" CodeLens, so both stay available).
  - The record is drawn on a character grid at the size of the printer file's page, with the paper's proportions: a line is as high, next to a character's width, as the page setup's lines and characters per inch make it (at a high LPI, a little taller, so lines of text stay readable).
  - **"📄 Page setup..."** sets that page: device type, length and width, overflow line, lines and characters per inch, and the unit of measure of the AFPDS keywords (`*INCH` or `*CM`), the way `CRTPRTF` sets them. It's kept for each source in VS Code (the source isn't changed), so every printer file opens on its own page. Until one is saved, the default is the source's `PAGESIZE`, or the size that fits everything in it (at least 66×132), with `*SCS`, 6 LPI, 10 CPI and `*INCH`; "Reset to default" goes back to it.
  - With a connection, **"Read from IBM i"** takes the page setup from the printer file already created with the source's name (in the member's library, or else in the library list), and saves it for the source. It can still be changed afterwards.

**What it shows**
  - Fields as `O` or `6` placeholders (the familiar SDA/DFU convention); hover one for its name and description.
  - A numeric field with an edit code (`EDTCDE`) or edit word (`EDTWRD`) at its worst-case edited width (commas, sign, separators), not just its raw length — including the date codes `EDTCDE(W)`/`EDTCDE(Y)`.
  - `COLOR`, `HIGHLIGHT` and `UNDERLINE`, at record and field level.
  - Records positioned with an explicit Line/Position, and "flow" records positioned with `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`.
  - AFPDS boxes and lines (`BOX`, `LINE`) are drawn over the page, measured in the page setup's unit and placed at its lines and characters per inch, so they line up with the fields, in their color (a color name, `*RGB` or `*CMYK`). Hover one for its keyword; click it to go to it in the source.
  - Images, page segments and overlays (`AFPRSC`, `PAGSEG`, `OVERLAY`) are shown as a box where they go, saying what they are (type, name, size). The preview can't show their content: it's in the object or the file, not in the source. With `*SIZE` the box has its size; without it (and always for `OVERLAY`, which has none) it's drawn dotted at a standard size. Their place and size can come from program values. Click one to go to it in the source.
  - Bar codes (`BARCODE`) are drawn where they print: bars for the linear codes, with their text under or over them, and the look of a QR Code, Data Matrix, PDF417 or MaxiCode (not their real pattern, which depends on the data). At the size in the source, or an approximate one, drawn faded, when it isn't there.
  - Fields and constants placed with `POSITION` (AFPDS; a constant is named `*NONE`) are shown at their exact place, their text's baseline at its measure as AFP prints it. They're selected like any other field, but not dragged (they have no line and position to rewrite): "Position..." in "⋮ Actions" changes their `POSITION`. With another record as Overlay, its boxes and lines show too, dimmed, so a record of fields can be seen on its form.
  - What's placed with `POSITION` is drawn in its `FONT` (its own, else its record's): at its `*POINTSIZE`, in its typeface when the preview knows its identifier (Helvetica, Times, Courier, Gothic... from IBM's font table; e.g. `2305` is Helvetica Bold). A uniformly spaced font prints at its pitch, whatever point size is asked. Any other identifier is drawn in the page's font, at its point size.
  - On a page whose device type prints with fonts (`*AFPDS`, `*AFPDSLINE`, `*IPDS`), fields and constants with a Line and Position are drawn in their `FONT` too, from their first column on their line, so the page looks as it prints. Lines stay as far apart as the LPI puts them, and each item keeps its columns for selecting and dragging. A field (its text is a placeholder, "OOOO") is cut at the room it has; a field placed with `POSITION`, at about its length in its own font. On any other device type (`*SCS`...), everything is drawn in the page's font, as before.
  - A `BOX`, `LINE` or `POSITION` that takes a measure from a program field (`&FIELD`, set by the program when it runs) is drawn with an example value. "📐 Program values: &TOP 1 (example), ..." above the page shows each field's value (marked while any is an example). Click it, or "Program values..." in the record's "⋮ Actions", to give each field the value the program would set: it's kept for the source in VS Code, by field name, so every record using it gets it.
  - A record with something from AFPDS the preview can't draw — `GDF` graphics (see **To Do** below), or another of these keywords with values it can't read — shows a warning banner naming the keyword, instead of rendering as if that content weren't there. Whatever the preview does understand in the same record still renders underneath.

**Indicators**
  - "Indicators" turns indicators on and off, to see which fields, constants and keywords print — including how a conditioned `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA` shifts everything printed after it, and indicators used only on a record- or file-level keyword. Only shown when the record uses indicators.

**Editing on the page**
  - Drag a field or constant to move it. The preview changes whichever applies: the explicit Line/Position, or the spacing keywords of a flow record.
  - "+ Field" / "+ Constant": click the button, then a spot on the page to place a new one there. A long constant is split across DDS continuation lines for you.
  - "⋮ Actions" (or a right-click on it) for whatever can be done with the selected field or constant. Each entry shows what it has set now (its attributes, indicators, spacing...):
    - "Edit Field": name, type and size from one small menu, with the size kept consistent with the type (e.g. no decimals on a character field). "Edit Text" for a constant.
    - "Fill to Width of..." for a constant.
    - "Attributes": `TEXT`, `COLOR`, `HIGHLIGHT`, `UNDERLINE`, `EDTCDE`, `EDTWRD`, `FONT`, `CHRID`.
    - "Indicators", and "Spacing": its own `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`, with the option to convert an explicit-Line record to flow positioning in one step.
    - "Position..." instead of "Spacing" for one placed with `POSITION` (AFPDS): its down and across, in the page setup's unit, or program fields (`&FIELD`), rewritten in its place in the source.
    - "Resolve Referenced Field", when it's still pending.
    - Copy and Delete.
  - With nothing selected (or a right-click on blank space), "⋮ Actions" is for the record: its attributes and spacing (not offered when its fields are placed with `POSITION`, which can't be used with spacing keywords), its boxes and lines, program values, rename, copy and delete.
    - "Boxes and Lines...": the record's `BOX` and `LINE` keywords, to edit, delete or go to in the source, and "Add Box..."/"Add Line...". A box or line is edited value by value, like the page setup: its corners (or start, length and direction), line width (`*NARROW`, `*MEDIUM`, `*WIDE` or a measure), the side a line's width grows to, and its color (a name, or `*RGB` in percentages). Measures are in the page setup's unit, or program fields (`&FIELD`). It's written in its place in the source, over as many lines as it takes (continued with `+`). Adding the first one to a record with fields placed by Line and Position, or spacing keywords, warns first: with `BOX`/`LINE`, `CRTPRTF` needs `POSITION` for all of them.
  - The selection's name, size and position show beside the Indicators checkbox (e.g. `PRSUBTOTAL (11,2) — Pos= 13, 113`); a bare `DATE`/`TIME`/`PAGNBR` constant shows its own name. Clicking empty space clears the selection.
  - Several items at the same position (e.g. each conditioned on a different indicator): hovering the cell shows a dashed outline, and clicking again cycles through them. The selection turns green instead of blue while it's one of them.

**Spacing and attributes at a glance**
  - A field or constant with its own `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA` shows an arrow while you hover it — `↑` spacing before, `↓` after, `↕` both — or always, with "Always show the spacing indicator" in the Configuration panel.
  - Once selected, its spacing keywords and its attributes (`COLOR`, `HIGHLIGHT`, `UNDERLINE`, `EDTCDE`, `FONT`, `CHRID`, `TEXT`) show as buttons under Indicators: click one to change it. Spacing buttons are lit blue when their indicator condition is met; removing a flag keyword (e.g. `CHRID`) asks first.
  - The record's own spacing and attributes (`HIGHLIGHT`, `ENDPAGE`, `FONT`) are listed beside the page, staying visible as you scroll, and the file's `SKIPB`/`SKIPA` in a row above it — all clickable to edit.

**Several records at once**
  - "Overlay": another record dimmed behind the one you're editing, to check alignment — e.g. a header against the detail line printed below it. "🔁 Repeat" tiles the overlay down the whole page.
  - Double-click the overlay, anywhere from the row where it starts downward, to switch to it: it becomes the record you're editing, and the one you left becomes the overlay.
  - "Compose sequence": several records together, each with its own repeat count, the way they print one after another (a header, several detail rows, a total line), with page breaks once the content passes the overflow line and optional headers repeated on every page. Each record's AFPDS boxes and lines are drawn on the page it prints on.

**The panel**
  - "📏 Ruler" for row and column numbers alongside the page.
  - "🗖 Focus" hides the source editor, to concentrate on the preview.
  - "🔍 Fit to Screen" scales the whole page into view, and a **Zoom** box (5–200%, in steps of 5) picks the scale yourself.

📖 Manual: [Page preview](https://christianlarsen.github.io/prtf-edit/guides/page-preview/) · [Page setup](https://christianlarsen.github.io/prtf-edit/guides/page-setup/) · [Several records at once](https://christianlarsen.github.io/prtf-edit/guides/several-records/) · [AFPDS](https://christianlarsen.github.io/prtf-edit/guides/afpds/) · [Bar codes and images](https://christianlarsen.github.io/prtf-edit/guides/barcodes-images/)

### 🧭 Structure tree
  - A **PRTF Structure** view in the Activity Bar lists the file, its records, and each record's fields and constants, kept in sync as you type.
  - The **File** node shows the source member's own name and its file-level attributes.
  - Each item shows a short summary (position, indicators, ...) and its own icon; click it to jump to its line.
  - "Collapse to Records" (in the view's title bar) folds everything back to the list of records.
  - Right-click for what applies to each element:

**File**
  - Spacing: `SKIPB`/`SKIPA` (the only spacing keywords valid at file level), applied before/after every record format as DDS does.

**Records**
  - New, rename, copy, delete.
  - Attributes (`HIGHLIGHT`, `ENDPAGE`, `FONT`) and spacing (`SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`).

**Fields**
  - Edit (name, type and size in one menu), rename, copy, delete.
  - Attributes and indicators.

**Constants**
  - Edit text, copy, delete, attributes and indicators.
  - Fill to Width of...: pad it with spaces to the printed width of another field or constant anywhere in the file — handy for lining up a heading with the field printed below it.

**Attributes and indicators**
  - Fields and constants: `TEXT`, `COLOR`, `HIGHLIGHT`, `UNDERLINE` and `FONT`; `EDTCDE` for numeric fields and `PAGNBR`; `EDTWRD` for numeric fields (not together with `EDTCDE`); `CHRID` for non-numeric fields. The same picker as the preview's "🎨 Attributes".
  - A graphic `FONT` name and `CHRID` can't apply to the same field: setting one while the other is in effect (directly, or through the record's own `FONT`) is blocked with an explanation.
  - Condition a field, constant or keyword — a record's own attribute included — on up to 9 ANDed indicators, or add an OR'd alternative. The continuation lines are written for you.
  - Copying a field or constant with its own `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA` asks whether to bring that spacing along, since it describes where the item sits relative to what's before it.

📖 Manual: [Structure tree](https://christianlarsen.github.io/prtf-edit/guides/structure-tree/) · [Records](https://christianlarsen.github.io/prtf-edit/guides/records/) · [Fields](https://christianlarsen.github.io/prtf-edit/guides/fields/) · [Constants](https://christianlarsen.github.io/prtf-edit/guides/constants/) · [Position and spacing](https://christianlarsen.github.io/prtf-edit/guides/spacing/) · [Attributes](https://christianlarsen.github.io/prtf-edit/guides/attributes/) · [Indicators](https://christianlarsen.github.io/prtf-edit/guides/indicators/)

### ✅ Help while editing the source
  - The **Problems** panel flags a record that mixes an explicit Line with `SPACEA`/`SPACEB`/`SKIPA`/`SKIPB` — DDS doesn't allow both positioning styles in the same record — before you compile.

### 📎 Referenced fields
  - A field with `R` in position 29 takes its type, length and decimals from another field (`REFFLD`, or the file's `REF`). Until it's resolved, the preview draws it as a one-character marker and the tree and status bar show it as pending.
  - Resolve one from the tree, or all at once from "N referenced fields pending" in the status bar or the preview: from a field earlier in the same source (`*SRC`), or from the connected IBM i's database, in library-list order.
  - What the source overrides — a new length, "+2", another type — is applied on top, and what follows it with "+n" moves to its real end.

📖 Manual: [Referenced fields](https://christianlarsen.github.io/prtf-edit/guides/referenced-fields/)

### 🔗 With a connection to IBM i
Through the [Code for i](https://marketplace.visualstudio.com/items?itemName=HalcyonTechLtd.code-for-ibmi) extension:
  - Referenced fields resolved from the database (see above).
  - The decimal format (`QDECFMT`) and the date separator (`QDATSEP`), read with one click from the "⚙ Configuration" panel.

### 🎛️ Configuration panel
  - Which levels' keywords the preview lists: file, record, field/constant.
  - The decimal and thousands separators (US/European) and the date separator (US `/` or European `-`) numeric fields are edited with: set by hand, read from the connected IBM i, or reset to default.
  - Whether the spacing indicator always shows.
  - Kept across sessions.

📖 Manual: [Configuration](https://christianlarsen.github.io/prtf-edit/guides/configuration/)

---

## 🚀 How to Use

1. Open a DDS printer file source (language id `dds.prtf`) in VS Code.
2. Click the **PRTF Structure** icon in the Activity Bar.
3. The **Definition** view appears automatically, showing the file, its records, fields, and constants.
4. Click any item to jump to it in the source, or use the preview icon on a record to open its **Page-Layout Preview**.

The **[Quick Start](https://christianlarsen.github.io/prtf-edit/quickstart/)** walks you through it with screenshots.

---

## ⚙️ Requirements

- Visual Studio Code **v1.75** or higher.
- Recommended: the [Code for i](https://marketplace.visualstudio.com/items?itemName=HalcyonTechLtd.code-for-ibmi) extension, for source member access and the `dds.prtf` language id.

---

## 🐞 Known Issues

This extension is under active development — some DDS keywords aren't supported yet (see **To Do** below). Please [open an issue](https://github.com/christianlarsen/prtf-edit/issues) if something isn't working as expected!

---

## 📝 To Do

- Wider AFPDS coverage, a step at a time: drawing `GDF` graphics, changing `AFPRSC`, `PAGSEG`, `OVERLAY` and `BARCODE` from the menus (they're drawn, but edited in the source for now), and DBCS.
- Remaining printer-control keywords not yet editable from the tree: `PRTQLTY`, `LPI`, `CPI`, `DUPLEX`, `DRAWER`, `OUTBIN`, `CDEFNT`, `CHRSIZ`, `DFNCHR`, `FNTCHRSET`, `FONTNAME`, `CCSID`, and a handful of others.
- Bug fixes as they turn up.
- Many new features to come!

---

## 📦 Version History
See the full changelog [here](./CHANGELOG.md).

### Latest
**1.2.0** - 2026-12-28
- Added: images, page segments and overlays (`AFPRSC`, `PAGSEG`, `OVERLAY`) are shown as a box where they print, with their type, name and size.
- Added: bar codes (`BARCODE`) are drawn where they print: bars for the linear codes, with their text, and the look of a QR Code, Data Matrix, PDF417 or MaxiCode, at the size in the source or an approximate one.
- Fixed: `FONT` 2309, 2310 and 2311 are drawn as Times New Roman bold, italic and bold italic.

---

## ⭐ Enjoying PRTF-edit?

If it's saving you trips to SEU or STRRLU, please consider [leaving a rating on the Marketplace](https://marketplace.visualstudio.com/items?itemName=ChristianLarsen.prtf-edit&ssr=false#review-details) — it takes 10 seconds and is the single biggest thing that helps other IBM i developers find it.

💬 **Feedback is welcome!** Please leave a comment, [open an issue](https://github.com/christianlarsen/prtf-edit/issues), and enjoy using PRTF-edit.
