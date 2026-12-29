# Changelog
All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

### Added
- **[A manual](https://christianlarsen.github.io/prtf-edit/)**, with a quick start, the usual changes step by step, and a guide with screenshots for each feature.

## [1.2.0] - 2026-12-28

### Added
- **Images, page segments and overlays** in the preview: `AFPRSC`, `PAGSEG` and `OVERLAY` are shown as a box where they print, with what they are (object type, name, size and rotation). With `*SIZE` (width then height in `AFPRSC`, height then width in `PAGSEG`) the box has its size; without it, and for `OVERLAY`, it's drawn dotted at a standard size, since the size is in the object or the file. Their place and size can be program fields (`&FIELD`), drawn with the record's program values; also with an overlay and in a composed sequence. Hovering one shows its keyword (and `*PATH`); clicking it goes to it in the source.
- **Bar codes** in the preview: a field (or constant) with `BARCODE` is drawn as its bar code, where it prints: bars for the linear codes (`CODE128`, `CODE3OF9`, `EAN13`, ...), with their human-readable text under or over them (`*HRI`, `*HRITOP`, `*NOHRI`), and the look of the 2D symbols, `QRCODE`, `DATAMATRIX`, `PDF417` and `MAXICODE` (not their real pattern). Its size is the one in the source (height in lines or `*UOM`, `*SWIDTH`, the QR version, the Data Matrix size), or else what a printer does with the defaults, drawn faded as approximate. `*VRT` turns it, to the left of its place, as it prints. A `QRCODE` without the modifier `X'02'` is marked: it may not print.

### Fixed
- `FONT` 2309, 2310 and 2311 (Times New Roman bold, italic and bold italic) are drawn bold, italic and bold italic: they were drawn as plain Times New Roman.

## [1.1.2] - 2026-12-21

### Fixed
- A `REFFLD` on its own line, under its field (as STRRLU writes a source, each keyword on its line), names the referenced file: it was only looked for on the field's own line, so the field was looked up in the same source and "not found".
- A "+n" after a field with `EDTCDE` or `EDTWRD` on its own line counts from the field's edited width, as when it's on the field's line.

## [1.1.1] - 2026-12-21

### Fixed
- A keyword split over two lines in the middle of a name, such as `REFFLD(record/field library/file)` when it doesn't fit in the 80 columns, is joined back whole. A `+` at the end of a line added a blank where the name was split, so the referenced file wasn't found; now `+` goes on from the next line's first nonblank character, and `-` from its position 45, as DDS defines them.

## [1.1.0] - 2026-12-19

### Added
- **Page setup** in the preview ("📄 Page setup..."): the device type, page length and width, overflow line, and lines and characters per inch of the printer file, the way `CRTPRTF` sets them. Kept for each source in VS Code (the source isn't changed), so every printer file opens on its own page; "Reset to default" goes back to the source's `PAGESIZE`, or the size that fits everything in it. It takes the place of the Rows, Cols and Overflow boxes in the toolbar, and the toolbar shows it in one line.
- **"Read from IBM i"** in the page setup: with a connection, takes the device type, page size, overflow line, LPI and CPI from the printer file already created with the source's name (looked for in the member's library, then in the library list), through `DSPFD` to `QTEMP`, and saves them for the source. A page measured in inches or centimeters (`PAGESIZE(... *UOM)`) becomes lines and positions at its LPI and CPI.
- **Unit of measure** in the page setup (`*INCH` or `*CM`, as `UOM` on `CRTPRTF`): the unit the AFPDS keywords (`BOX`, `LINE`, `POSITION`...) measure in. "Read from IBM i" reads it too.
- **AFPDS boxes and lines** in the preview: `BOX` and `LINE` are drawn over the page, measured in the page setup's unit and placed at its lines and characters per inch, with their line width (on the inside of a box; `*TOP`/`*BOT`, `*LEFT`/`*RIGHT` for a line; `*NARROW`, `*MEDIUM` and `*WIDE` as 1, 2 and 3 pixels) and a named color. Hovering one shows its keyword; clicking it goes to it in the source. Also in a composed sequence: each record's boxes and lines on the page it prints on, even a record with nothing but them. Checked against the spooled file shown as PDF.
- **AFPDS `POSITION`** in the preview: a field placed with `POSITION` is shown at its exact place (in the page setup's unit, at its lines and characters per inch), its text's baseline at the measure given, as the spooled file prints it. It's selected like any other field, but not dragged.
- With another record as Overlay, its `BOX` and `LINE` show too, dimmed, so a record of fields can be seen on its form.
- **`FONT` for `POSITION`**: a field or constant placed with `POSITION` is drawn in its `FONT` (its own, else its record's), at its `*POINTSIZE` and in its typeface when the preview knows the font identifier (Helvetica, Times, Courier, Gothic... from IBM's font table), so a page of small proportional text looks as it prints instead of in the page's 10-CPI Courier. A uniformly spaced font prints at its pitch (120 / CPI points), as IBM documents.
- **`FONT` on AFPDS and IPDS pages**: with the page setup's device type `*AFPDS`, `*AFPDSLINE` or `*IPDS`, fields and constants with a Line and Position are drawn in their `FONT` (its own, else its record's) too, from their first column, on their line. Lines stay as far apart as the LPI puts them, and each item keeps its columns, so selecting and dragging work as before. A field's placeholder is cut at the room it has on the page (a field placed with `POSITION`, at about its length in its own font), so it doesn't run over what follows it. On `*SCS` and the other device types, nothing changes.
- **"Position..."** in "⋮ Actions" for a field or constant placed with `POSITION`, in place of "Spacing..." (spacing keywords can't be used with it): asks for its down and across — measures in the page setup's unit (0 to 22.75 in, 57.79 cm), or program fields (`&FIELD`) — and rewrites its `POSITION` in its place in the source, keeping the other keywords on its line. The record's "Spacing..." isn't offered either when its fields are placed with `POSITION`.
- **"Boxes and Lines..."** in the record's "⋮ Actions": lists its `BOX` and `LINE` keywords, to edit, delete or go to in the source, and adds new ones. A box or line is edited value by value in a menu like the page setup's: corners (or start, length and direction), line width (`*NARROW`, `*MEDIUM`, `*WIDE` or a measure), the side a line's width grows to, and color (a color name, or `*RGB` as percentages); measures in the page setup's unit, or program fields (`&FIELD`). It's written in its place, split over continuation lines (`+`) when it doesn't fit on one, keeping a line's conditioning indicators. Adding the first one to a record that has fields placed by Line and Position, or spacing keywords, warns first, since `CRTPRTF` needs `POSITION` for all of them then.
- **Program values**: a `BOX`, `LINE` or `POSITION` measured from a program field (`&FIELD`, which the program sets when it runs) is drawn too, with an example value. "📐 Program values: ..." above the page shows each field's value, marked while any is an example. Clicking it, or "Program values..." in the record's "⋮ Actions", gives each field the value the program would set; it's kept for the source in VS Code (not in the source), by field name, so every record using the field gets it.

### Changed
- The preview's page has the paper's proportions: the height of a line follows the page setup's lines and characters per inch (at 6 LPI and 10 CPI, a line is as high as its font, not 1.35 times), so the page — and boxes, lines and `POSITION` fields on it — looks as it prints. At a high LPI it stays a little taller, so lines of text don't run into each other. The README's screenshot shows it.

### Fixed
- A keyword continued on the next line with `+` (not only `-`) is read whole, as DDS allows.
- A constant placed with `POSITION` (named `*NONE` in the name columns, its text on the next lines) is read as a constant, and placed on the page like a field with `POSITION`. It was read as a field called `*NONE`, 0 long, and not shown.
- A `BOX` or `LINE` with `(*COLOR *RGB red green blue)` or `(*COLOR *CMYK ...)` is drawn in that color (it was drawn black). Each value is a percentage, 0 to 100, as IBM's `COLOR` keyword gives them: `*RGB 95 95 95` is a very light grey.
- The structure tree shows the `POSITION(...)` of a field or constant placed with it, instead of a line and position it doesn't have.

## [1.0.0] - 2026-12-17

### Added
- **"Collapse to Records"** in the structure tree's title bar: folds everything back to the list of records, so a long file is easy to find your way around again. Jumping to another record by double-clicking the preview's overlay does the same before showing it, so only the record you're on stays open.
- **Referenced fields** (`R` in position 29, `REFFLD`/`REF`): their real type, length and decimal positions are resolved on request, from a field earlier in the same source (`*SRC`, or no file named) or from the connected IBM i's database (through Code for i, in library-list order). A pending field has a "Resolve Referenced Field" button in the tree, and "N referenced fields pending" in the status bar and in the preview resolves them all. Once resolved, the preview prints it at its real width and places what follows it with "+n" correctly; the length, type and decimals the source overrides ("+2", a new length...) are applied on top.
- The preview draws a referenced field not resolved yet as a one-character marker, in its own color, and the selection line says whether a referenced field is resolved, defined in the source or still pending.
- **"⋮ Actions"** in the preview: one menu for everything that can be done with the selected field or constant — edit, attributes, indicators, spacing, fill to width, resolve a referenced field, copy, delete — or, with nothing selected, with the record — attributes, spacing, rename, copy, delete. Each entry shows what is set for it now, and the menu's title the selection, as above the page. It takes the place of the Edit, Attributes, Spacing and Delete buttons. A right-click on the page opens it too (it used to open the spacing editor, which is in the menu).

### Fixed
- A field or constant placed with "+n" after a field with `EDTCDE`/`EDTWRD` now starts n positions after the field's *edited* width, as STRRLU and the compiler place it: after a 9,2 field with `EDTCDE(J)` (`9,999,999.99-`, 13 positions), not after its 9 digits — which drew it over the end of the number. The same for `PAGNBR` with an edit code that adds a thousands separator.
- Editing a referenced field's name no longer writes a length and type into its source line (which made it stop taking them from the field it refers to).

### Changed
- The preview's toolbar is laid out by purpose: what's on the page and its size, then the page and what's shown on it (size, overlay, compose sequence), then the tools, then the indicators with the selection. The selection line and the "Field keywords", "Record keywords" and "File keywords" labels keep their place (dimmed when there's nothing to list), so selecting something no longer moves the page.
- No longer marked as **Preview** on the Marketplace: the extension is ready for everyday use. A clearer Marketplace description, and more keywords to find it by (`printer file`, `report designer`, `strrlu`, ...).
- README: why PRTF-edit (STRRLU is withdrawn in IBM i 7.6), the features grouped by area, and a screenshot.

### Refactored
- The preview's page is now built once and updated in place on every change, instead of being reloaded whole. No visible change.

## [0.5.3] - 2026-09-23

### Fixed
- The preview's record positioning folded the file's own `SKIPB`/`SKIPA` into every record format's layout — an *absolute* jump, so it silently reset the running position back to the same fixed line regardless of where a chained record, a composed sequence, or an overlay tile actually started. This broke the overlay's "🔁 Repeat" toggle in a file with a file-level `SKIPB`: every repeated tile re-simulated to that same fixed line as the first, so only one copy ever showed and Repeat appeared to do nothing. The preview no longer factors the file's own spacing into its layout math at all (it's still shown, and editable, as its own row of buttons above the page) — only a record's and its fields'/constants' own keywords drive where things land.
- "🔁 Repeat" itself re-simulated the whole overlay record from a later starting line for each tile, which a *record*-level `SKIPB` (also an absolute jump) could reset the same way. It now simulates one occurrence just once and tiles that down the page by multiples of its own natural height instead.

## [0.5.2] - 2026-09-21

### Fixed
- Adding a field or constant in the preview to a flow-positioned record (one placed with `SPACEB`/`SPACEA` instead of an explicit Line) always put it at the end of the record, so any target row above the last printed row landed on that last row instead. It is now inserted in source order — after the last item on or above the chosen row, before the first one below — and gives back to the following item the `SPACEB` it consumes, so the rest of the record keeps its rows.

## [0.5.1] - 2026-09-20

### Added
- **Double-click an overlaid record** in the preview — anywhere from the row it starts on downward, even on empty space — to jump to it: it becomes the record being edited, and the one you were on becomes the overlay — so two records can be edited back and forth against each other. The source editor and the Definition tree follow to the new record, and the page keeps its scroll position.

### Fixed
- Dragging a flow-positioned field sideways with an "Overlay" active, in a record whose own `SKIPB` jumps to an absolute line, made the field swap places with the one before it, as if it had been dragged up a row. The overlay's height was being subtracted from the drop row even though that `SKIPB` makes the record land on the same rows regardless of the overlay.
- The preview jumped back to the top after every edit (e.g. dropping a field placed low on the page); it now keeps its scroll position.
- The Zoom box showed 80 while the page was actually displayed at 100%, so raising it to 85 made the page shrink. It now starts at 100.

## [0.5.0] - 2026-09-20

### Added
- **Zoom** in the preview toolbar, next to "Fit to Screen": type a percentage (5–200%, in steps of 5, or use the arrows) to scale the page by hand — handy when Fit to Screen leaves everything too small. Zoom and Fit to Screen are mutually exclusive, and the chosen zoom survives re-renders.
- **Spacing indicator** setting in the Configuration panel: "Always show the spacing indicator". Off by default, in which case the indicator only appears while hovering a field/constant that has spacing.
- Selecting a field or constant now also lists its other appearance keywords (`COLOR`, `HIGHLIGHT`, `UNDERLINE`, `EDTCDE`, `FONT`, `CHRID`, `TEXT`) as buttons in the same row as its spacing, separated from the spacing buttons by a vertical bar — click one to edit it directly, without going through the "🎨 Attributes" picker first.
- The record's own spacing and attributes (`HIGHLIGHT`, `ENDPAGE`, `FONT`) are now shown in full, stacked vertically beside the page (spacing first, a rule, then attributes), each one clickable to edit — replacing the lone "S" badge.
- The file's own spacing (`SKIPB`/`SKIPA`) is now shown in full too, as a row of buttons above the page starting at its top-left corner, each one clickable to edit — replacing the "📄 S" toolbar button.
- Clicking an attribute button that would simply remove a flag keyword (`HIGHLIGHT`, `UNDERLINE`, `CHRID` on a field/constant; `HIGHLIGHT`, `ENDPAGE` on a record) now asks for confirmation first, so it can't disappear unnoticed.
- **"✏️ Edit Field" / "✏️ Edit Text"** button in the preview toolbar (enabled once a field or constant is selected; it reads "Edit Text" for a constant, "Edit Field" for a field), plus an **"Edit Field..."** entry in a field's Definition-tree menu. For a field it opens a small menu with its name, type and size, each editable, then "Apply changes" writes them together. Changing the type keeps the size consistent: a numeric field turned character loses its decimals, numeric is capped at 63 digits, and a date/time/timestamp has no size of its own. A referenced (REFFLD) field only offers its name. If the new type makes an existing `EDTCDE` or `CHRID` invalid, it says so.
- Each keyword group in the preview is now labelled with its level — "File keywords" (above the page), "Record keywords" (beside it), "Field keywords" (in the toolbar for a selected field or constant) — and the Configuration panel has a new **Keywords** section to show or hide each level: "View file keywords", "View record keywords", "View field/constant keywords" (all on by default).
- **`EDTWRD`** can now be set on a numeric field, from "🎨 Attributes" or its own button: a prompt for the edit word (each blank is a digit position; it warns, without blocking, when the number of digit positions doesn't match the field's digits). `EDTWRD` and `EDTCDE` can't apply to the same field, so setting one over the other asks to replace it in place.

### Changed
- The area around the page in the preview is now a darker gray, so the white sheet stands out from what surrounds it.
- A field or constant with its own `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA` is now marked with an arrow instead of an "S": `↑` for spacing before it, `↓` for spacing after it, `↕` for both.

### Fixed
- "Fit to Screen" measured the page's own width after the container around it had already been resized to the scaled size, so the page itself shrank along with it and later rescaling started from an already-shrunk size. The page's natural size no longer depends on that container.
- The record's spacing/attribute buttons beside the page grew wider as the zoom went down, since the column holding them absorbed the space the shrinking page left over. They now keep a constant size at any zoom.

## [0.4.0] - 2026-09-13

### Added
- A **"Preview (PRTF-edit)" CodeLens** above every record definition, alongside whatever other extension's own "Preview" CodeLens may already sit there, so the page-layout preview can be opened straight from the source without switching to the Definition tree first.

### Changed
- The Definition tree now uses VS Code's own codicon set for its record/field/constant/attribute/indicator icons, instead of emoji glyphs — renders consistently across themes and platforms.
- An "Attributes" or "Indicators" group with nothing in it (a field/constant/record/file with none) no longer shows up as an empty, unexpandable row — it's left out of the tree entirely.
- The "Indicators..." editor now shows each existing OR'd condition as its own row, with edit/trash buttons right on it, instead of asking "what do you want to do?" first.

## [0.3.0] - 2026-09-07

### Added
- **Configuration panel**: a new "⚙ Configuration" button in the preview toolbar opens a panel to choose the decimal/thousands-separator convention (US/European) and the date-separator convention (US `/` / European `-`) the preview renders edited numeric fields with — set by hand, fetched from a connected IBM i's `QDECFMT`/`QDATSEP` system values, or reset to default. Persists across sessions.
- `EDTWRD()` (Edit Word) is now rendered in the preview: previously ignored entirely, a field carrying it showed as a plain, unedited placeholder instead of the actual edit-word mask.
- `EDTCDE(W)` and `EDTCDE(Y)` (the date-editing codes) are now rendered in the preview, using IBM i's own length-dependent digit/separator patterns and the Configuration panel's date-separator setting.
- **Selection status line** in the preview toolbar: selecting a field shows its name, size, and position (e.g. `PRSUBTOTAL (11,2) — Pos= 13, 113`); a constant shows `1 constant selected — Pos= ..., width N` — or, for a bare system-keyword constant (`DATE`/`TIME`/`PAGNBR`), its own name instead of the generic message.
- A warning banner when the previewed record uses an AFPDS-only keyword this extension doesn't draw yet (`BOX`, `LINE`, `GDF`, `OVERLAY`, `PAGSEG`, `POSITION`, `AFPRSC`, `BARCODE`) — the same idea as RLU's own notice, except the rest of the record (whatever the preview *does* understand) still renders below it instead of being replaced entirely.
- Two or more fields/constants sharing the exact same position (e.g. each conditioned on a different indicator) are no longer silently unreachable behind whichever one happened to render on top: that cell now shows a dashed outline on hover, and clicking it again cycles through the rest — the selection square itself turns green instead of blue while what's selected is one of these stacked items.

### Fixed
- Dragging a flow-positioned field/constant horizontally only (no intended row change) while an "Overlay" declared *earlier* in the source was active could still silently add or change that item's own `SPACEB` — the overlay's own flow height was being counted as part of the dragged item's row without the drag math accounting for it.
- The record-level spacing "S" badge, pinned to the page's own top-left corner, scrolled away with the rest of the page on a tall record — ending up sliding behind (or over) the toolbar instead of staying visible. It now stays pinned near the top of the visible page as you scroll, however long the page is.
- The "🗖 Focus"/"🗗 Show code" button lost its blue "active" highlight (though not its label) on any full re-render while focus mode was on — e.g. switching to a different record — since that highlight was only ever applied from the button's own click handler, not baked into the toolbar's own markup.

## [0.2.3] - 2026-08-30

### Fixed
- Deleting a field, constant, or record that ended up as the very last line(s) of the source (or clearing its last keyword, e.g. a trailing `SPACEB`) left a blank final line behind instead of removing it, since that line has no trailing newline of its own to delete along with it. A field/constant/record added afterward would then land after that stray blank line.

## [0.2.2] - 2026-08-30

### Added
- **Fit to Screen** button in the preview toolbar: scales the whole page to fit the visible area, so content placed far down a tall page (e.g. row 60 of 66) is visible right away instead of requiring a scroll.

### Fixed
- Clicking a record's (or field's/constant's) own name directly in the tree forced it open even when you meant to just select it, since a plain click both selects *and* toggles a collapsible row by default. Every navigable tree node now runs its click as a real "go to source" action instead, so selecting it no longer also expands it — the disclosure arrow (or "Expand All") still does. Selecting a field or constant from the preview still opens the tree down to it, same as before.
- The preview always started at a fixed 66x132 page size, silently clipping anything printed past column 132 on reports written wider than that (e.g. landscape layouts). It now starts from the file's own `PAGESIZE(lines columns)` keyword when declared, or otherwise sizes itself to fit every field and constant actually placed in the file. The toolbar's rows/cols inputs still work the same as before.
- A constant whose Position lands alone on its own line, with one or more keywords (`SPACEB`, `UNDERLINE`, `HIGHLIGHT`, ...) coded *before* its actual literal or system keyword (`DATE`/`TIME`/`PAGNBR`) — a shape RLU itself produces — had the first of those keywords misread as the constant's own text, showing up as a bogus extra "constant" in both the tree and the preview instead of as one of the real constant's attributes.

## [0.2.1] - 2026-08-29

### Added
- Releases are now also published to the [Open VSX Registry](https://open-vsx.org/), alongside the VS Code Marketplace — so editors that pull extensions from Open VSX (VSCodium, Windsurf, Cursor, ...) get updates too.

### Fixed
- Adding the first field or constant to a record that already had a record-level `SKIPB`/`SKIPA`/`SPACEB`/`SPACEA` (and no fields/constants yet) wrote it at an explicit Line/Position instead of following the record's own flow-mode style — a real `CRTPRTF` conflict (`CPD7826`/`CPD7860`). The "+ Field"/"+ Constant" placing mode now recognizes an empty flow-mode record correctly and positions the new item via `SPACEB`, matching the record's existing style.

## [0.2.0] - 2026-08-26

### Added
- **At-a-glance spacing marker**: a small blue "S" in the bottom-right corner of any field or constant that carries `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`, visible without having to select it first.
- **Spacing row** in the preview toolbar, right under Indicators: once a field or constant is selected, each of its own spacing keywords shows as its own toggle-style button — lit blue when that keyword's indicator condition (if any) is currently satisfied under the live simulation, plain otherwise. Clicking one jumps straight to changing its value, skipping the "which keyword" picker.
- **Record- and file-level spacing badges**: a blue "S" pinned to the previewed page's top-left corner for the record's own `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`, and a "📄 S" in the toolbar for the file's own `SKIPB`/`SKIPA` — both reflect the live indicator simulation the same way, and open the same spacing editor on click.

### Fixed
- An indicator used only to condition a file-level `SKIPB`/`SKIPA` never appeared in the "Indicators" simulation toggle row, so it couldn't be turned on/off to preview its effect.

## [0.1.2] - 2026-08-24

### Changed
- Extension icon: wider hexagon, closer to the rest of the DDS-edit family.
- README badges: version and installs, back via `vsmarketplacebadges.dev`.

## [0.1.1] - 2026-08-23

### Fixed
- README badges: the version/installs/rating badges from `vsmarketplacebadges.dev` render as broken images on the Marketplace listing (an ongoing, known outage affecting that service and shields.io's own dynamic Marketplace badges alike). Replaced with static badges (license, a plain link to the Marketplace listing) that don't depend on that API.

## [0.1.0] - 2026-08-23

### Added
- Initial release of **PRTF-edit** (Preview).
- **Definition tree** for DDS printer file source: File, Records, Fields, and Constants, kept in sync automatically as you type, with click-to-navigate to the source line.
  - The File node shows the source member's own name and its file-level attributes.
- **Page-layout preview**: a print-style simulation of a record's layout on a configurable character grid (rows × columns), with `O`/`6` field placeholders and edit-code-aware widths for numeric fields.
  - `COLOR`, `HIGHLIGHT`, and `UNDERLINE` render visually, at both record and field level.
  - Drag & drop repositioning for both explicit Line/Position records and "flow" records (`SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`), adjusting whichever positioning style applies.
  - "+ Field" / "+ Constant" placement directly on the page.
  - In-place editing from a selected field/constant: Delete, Attributes, and Spacing, without leaving the preview.
  - **Overlay**: show another record dimmed behind the one being edited, with an optional "repeat" mode that tiles it down the whole page — handy for aligning a totals record against a detail record positioned much further down.
  - **Compose sequence**: preview several record formats together, each with its own repeat count, the way they'd actually print in sequence (header, detail rows, totals), with automatic page breaks and optional repeating "standing" headers.
  - **Indicators** simulation: toggle which indicators are on/off to preview conditional fields, constants, and keywords — including a conditioned `SKIPB`/`SPACEB`/`SPACEA`/`SKIPA` shifting everything printed after it, and indicators used only on a record-level keyword.
  - **Ruler** (row/column numbers) and **Focus mode** (hide the source editor) toggles.
- **Context menu actions** from the Definition tree:
  - Records: New, Rename, Copy, Delete; edit Attributes (`HIGHLIGHT`, `ENDPAGE`, `FONT`); edit Spacing (`SKIPB`/`SPACEB`/`SPACEA`/`SKIPA`).
  - Fields: Rename, Copy, Delete; edit Attributes (`TEXT`, `COLOR`, `HIGHLIGHT`, `UNDERLINE`, `EDTCDE` for numeric fields, `FONT`, `CHRID`); edit Indicators.
  - Constants: Edit Text, Fill to Width of..., Copy, Delete; edit Attributes; edit Indicators.
  - File: edit Spacing (`SKIPB`/`SKIPA`) — applied before/after every record format in the file, matching real DDS semantics.
  - `FONT` and `CHRID` are checked against each other before applying: a graphic font name and `CHRID` can't be combined on the same field per DDS, so setting one while the other is already in effect (directly, or inherited from the record's own `FONT`) is blocked with an explanation.
- **Indicators**: condition a field, constant, or keyword — including a record's own attribute — on up to 9 ANDed indicators, or add an OR'd alternative, with DDS's own continuation-line rules handled automatically.
- **Diagnostics**: the Problems panel flags a record format that mixes an explicit Line entry with `SPACEA`/`SPACEB`/`SKIPA`/`SKIPB` — a real `CRTPRTF` rejection — before you ever try to compile it.
