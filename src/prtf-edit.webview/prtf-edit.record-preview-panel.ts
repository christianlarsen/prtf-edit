/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.record-preview-panel.ts
*/

import * as vscode from 'vscode';
import { PrtfElement, PrtfField, PrtfConstant, PrtfRecord, PrtfFile, PrtfAttribute, PrtfIndicator, systemKeywordPlaceholder, isLiteralConstantValue, findTextKeyword, findUnsupportedAfpdsKeywordsInRecord, groupIndicatorsByCondition } from '../prtf-edit.model/prtf-edit.model';
import { simulateRecordFlow, resolveFlowModeMove, parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { ExtensionState } from '../prtf-edit.states/state';
import { revealInTree, PrtfTreeProvider } from '../prtf-edit.providers/prtf-edit.providers';
import { moveElement } from '../prtf-edit.commands/prtf-edit.move-element';
import { addConstantAt } from '../prtf-edit.commands/prtf-edit.add-constant';
import { addFieldAt } from '../prtf-edit.commands/prtf-edit.add-field';
import { editSpacing, editRecordSpacing, editFileSpacing, keywordPattern, SPACING_KEYWORDS, FILE_SPACING_KEYWORDS } from '../prtf-edit.commands/prtf-edit.edit-spacing';
import { editPosition, currentPositionArgs, parseMeasureToken } from '../prtf-edit.commands/prtf-edit.edit-position';
import { ShapeDraft, recordShapes, newShapeDraft, shapeDraftOf, shapeKeywordText, writeShape, RecordShape } from '../prtf-edit.commands/prtf-edit.edit-shapes';
import { deleteElement } from '../prtf-edit.commands/prtf-edit.delete-element';
import { editField } from '../prtf-edit.commands/prtf-edit.edit-field';
import { editConstantText } from '../prtf-edit.commands/prtf-edit.edit-constant-text';
import { editAttributes, editRecordAttributes } from '../prtf-edit.commands/prtf-edit.edit-attributes';
import { parseEdtcde, parseEdtwrd, editedNumericPlaceholder, editedPagnbrPlaceholder } from '../prtf-edit.utils/prtf-edit.edit-codes';
import { getDateSeparator } from '../prtf-edit.utils/prtf-edit.date-format';
import { getKeywordVisibility } from '../prtf-edit.utils/prtf-edit.keyword-visibility';
import { getSpacingMarkerAlwaysVisible } from '../prtf-edit.utils/prtf-edit.spacing-marker';
import { hasCodedLength } from '../prtf-edit.utils/prtf-edit.referenced-definition';
import { getPendingReferencedFields, getIBMiConnection, readPrinterFileAttributes } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';
import { collectAfpdsShapes, collectAfpdsResources, AfpdsResource, findBarcode, AfpdsBarcode, findPosition, findFont, AfpdsFont, AfpdsPosition, AfpdsShape, ShapeRect, ShapeWidth, ProgramValues, programFieldsOfRecord, recordProgramValues } from '../prtf-edit.utils/prtf-edit.afpds-shapes';
import { PageSetup, DEVICE_TYPES, LPI_VALUES, CPI_VALUES, UOM_VALUES, DEFAULT_DEVTYPE, DEFAULT_LPI, DEFAULT_CPI, DEFAULT_UOM, MAX_PAGE_SIZE, defaultPageSetup, pageSetupFromPrinterFile, normalizePageSetup, pageSetupSourceKey, getStoredPageSetup, savePageSetup, forgetPageSetup, getStoredProgramValues, saveProgramValues } from '../prtf-edit.utils/prtf-edit.page-setup';

/** Default page size (66 lines is the traditional 11" @ 6 LPI page; 132 columns is 10 CPI on
 * standard wide computer paper — both just starting points, editable in the toolbar). */
const DEFAULT_ROWS = 66;
const DEFAULT_COLS = 132;

/** Matches a file-level PAGESIZE(lines columns) keyword, e.g. "PAGESIZE(66 198)" — possibly
 * alongside other keywords on the same raw attribute line (DEVICE(*PRINTER) PAGESIZE(66 198)). */
const PAGESIZE_PATTERN = /PAGESIZE\s*\(\s*(\d+)\s+(\d+)\s*\)/i;

/**
 * Picks the initial rows/cols for a freshly opened preview: the file's own PAGESIZE keyword when
 * it declares one (e.g. a wide/landscape layout), otherwise the smallest size that still fits
 * every field/constant in the file — so a report designed wider or taller than the traditional
 * 66x132 default doesn't get silently clipped. Only used as a starting point; the toolbar's
 * rows/cols inputs (setPageSize) can still override it same as always.
 */
function computeAutoPageSize(elements: PrtfElement[]): { rows: number; cols: number } {
	const file = elements.find((el): el is PrtfFile => el.kind === 'file');
	for (const attr of file?.attributes ?? []) {
		const match = attr.value.match(PAGESIZE_PATTERN);
		if (match) {
			return { rows: clampPageSize(match[1], DEFAULT_ROWS), cols: clampPageSize(match[2], DEFAULT_COLS) };
		};
	};

	let rows = DEFAULT_ROWS;
	let cols = DEFAULT_COLS;
	for (const record of elements) {
		if (record.kind !== 'record') {continue;};
		for (const item of collectPageItems(elements, record.name)) {
			rows = Math.max(rows, item.row);
			cols = Math.max(cols, item.col + item.text.length - 1);
		};
	};
	return { rows: clampPageSize(rows, DEFAULT_ROWS), cols: clampPageSize(cols, DEFAULT_COLS) };
};

interface PageItem {
	row: number;
	col: number;
	text: string;
	/** Source line to navigate to / highlight from — a field's own line, or a constant's first
	 * line (its literal text may continue across several). */
	lineIndex: number;
	/** 'field' or 'constant' — which kind of element this item came from. Used to build the
	 * selection status line (see buildSelectionLabel). */
	kind: 'field' | 'constant';
	/** For a referenced field: whether its definition was resolved, is defined in the source, or
	 * is still pending (see PrtfField.reference). */
	reference?: 'resolved' | 'defined' | 'pending';
	/** A field's own name, always set. For a constant, only set when it's a bare system-keyword
	 * invocation (DATE/TIME/PAGNBR — see isLiteralConstantValue) rather than a quoted literal: a
	 * quoted literal's raw DDS "name" is just its text, already captured in `text` above, not a
	 * meaningful label on its own — but PAGNBR and friends are worth naming in the selection
	 * status line the same way a field's name is (see buildSelectionLabel). */
	name?: string;
	/** The field's own data length/decimals, straight from PrtfField — unset for a referenced
	 * field (its real length lives in the external database field, not readable here) or a
	 * constant (see `text.length` for its printed width instead). */
	length?: number;
	decimals?: number;
	/** Shown as a hover tooltip over this item's cells: a field's name (plus its TEXT() keyword
	 * description, if any), or a constant's TEXT() description alone (its own text already says
	 * what it prints, so it only gets a tooltip when there's documentation to add). */
	title?: string;
	/** True when the field/constant carries the UNDERLINE keyword — rendered with underline in
	 * the preview so keyword-driven appearance isn't invisible next to the plain O/6 placeholders. */
	underline?: boolean;
	/** True when this item's row came from simulating SPACEB/SPACEA/SKIPB/SKIPA flow rather than
	 * an actual Line entry (positionSource === 'flow') — there's no Line entry in the source to
	 * rewrite, so dragging it only moves its Position (column); the row snaps back to where it
	 * already was. */
	flowPositioned?: boolean;
	/** True when the field/constant carries the HIGHLIGHT keyword (or its owning record does —
	 * HIGHLIGHT is valid at either level, and applies to every field in the record when set at the
	 * record level) — rendered bold. */
	bold?: boolean;
	/** CSS color from a field's COLOR(color-name) keyword — the named-color form only; the RGB/
	 * CMYK/CIELAB/Highlight color models are device-calibrated values with no simple mapping, so
	 * those render in the default color (see getColor). */
	color?: string;
	/** For a field placed with POSITION (AFPDS): where, in the file's unit. It has no place in the
	 * character grid (`row`/`col` are 0) — it's drawn over the page at its exact place instead, its
	 * text's baseline at `down` (see renderPositionedItemsHtml). */
	afpPosition?: AfpdsPosition;
	/** Its FONT (or its record's), drawn at its typeface and point size: placed with POSITION,
	 * always (see renderPositionedItemsHtml); in the grid, on a page that prints with fonts (see
	 * renderLineHtml). */
	afpFont?: AfpdsFont;
	/** The bar code it prints as (BARCODE): drawn in its place instead of its text */
	barcode?: AfpdsBarcode;
	/** True for an item from the overlaid (background) record, not the one being previewed —
	 * dimmed and non-interactive, a read-only reference layer to check against while editing the
	 * active record. */
	overlay?: boolean;
	/** 1-based page number, for a composed sequence long enough to spill past the configured
	 * overflow/page length (see collectComposedPageItems) — `row` is relative to this page, not a
	 * running total across pages. Undefined (treated as page 1) outside composition, where
	 * pagination doesn't apply. */
	page?: number;
	/** This item's own SKIPB/SPACEB/SPACEA/SKIPA keyword(s), if any — rendered as small toggle-style
	 * buttons (same look as the Indicators row) once the item is selected; `active` reflects whether
	 * that particular keyword's own indicator condition (if it has one) is currently satisfied under
	 * live simulation, same as any other conditioned keyword. Clicking one reopens editSpacing preset
	 * to that keyword instead of asking which one via right-click's QuickPick. */
	spacing?: { keyword: string; value: number; active: boolean }[];
	/** At-a-glance corner markers so an item's indicators/spacing/attributes don't stay invisible
	 * until it's clicked: 'I' when the item itself (or any of its own attribute lines, including a
	 * conditioned spacing keyword) carries an indicator condition; 'S' when it has any of its own
	 * SKIPB/SPACEB/SPACEA/SKIPA (mirrors `spacing` above); 'A' when it has any of its own TEXT/
	 * COLOR/HIGHLIGHT/UNDERLINE/EDTCDE — the keywords the "🎨 Attributes" command edits. Presence
	 * only, not live indicator state (that distinction is what the spacing row's own on/off already
	 * shows once selected). */
	flags?: { indicators: boolean; spacing: boolean; attributes: boolean };
	/** This item's own appearance keywords (COLOR/HIGHLIGHT/UNDERLINE/EDTCDE/FONT/CHRID/TEXT) that are
	 * actually set, for the same toolbar row as `spacing` — one clickable button each, which reopens
	 * editAttributes preset to that keyword. */
	attrs?: AttributeEntry[];
};

/** One set appearance keyword, as a button: `kind` is editAttributes/editRecordAttributes' own
 * discriminator, `label` the keyword as written (long values shortened), `active` the same
 * indicator-condition on/off as a spacing entry. */
type AttributeEntry = { kind: string; label: string; active: boolean; title: string };

/** Keywords a field/constant's attribute row lists, in display order (TEXT last — it's the longest). */
const ITEM_ATTRIBUTE_KINDS = ['COLOR', 'HIGHLIGHT', 'UNDERLINE', 'EDTCDE', 'EDTWRD', 'FONT', 'CHRID', 'TEXT'] as const;
/** Same, for a record format — the only ones editRecordAttributes understands. */
const RECORD_ATTRIBUTE_KINDS = ['HIGHLIGHT', 'ENDPAGE', 'FONT'] as const;

const ATTRIBUTE_PATTERNS: Record<string, RegExp> = {
	COLOR: /\bCOLOR\(\s*([^)]*?)\s*\)/i,
	HIGHLIGHT: /\bHIGHLIGHT\b/i,
	UNDERLINE: /\bUNDERLINE\b/i,
	ENDPAGE: /\bENDPAGE\b/i,
	EDTCDE: /\bEDTCDE\(\s*([^)]*?)\s*\)/i,
	FONT: /(?:\b|(?<=\d))FONT\(((?:[^()]|\([^()]*\))*)\)/i,
	CHRID: /(?:\b|(?<=\d))CHRID\b/i,
	TEXT: /\bTEXT\(\s*'((?:[^']|'')*)'\s*\)/i,
	EDTWRD: /\bEDTWRD\(\s*'((?:[^']|'')*)'\s*\)/i
};

const ATTRIBUTE_LABEL_MAX = 18;

/** Reads whichever of `kinds` are actually set on `attributes`, for the preview's attribute
 * buttons. Quoted literals are blanked out before matching every keyword but TEXT, so a constant's
 * own text (or a TEXT description) that happens to contain e.g. "highlight" isn't read as one. */
function readAttributeEntries(attributes: PrtfAttribute[] | undefined, kinds: readonly string[], activeIndicators: Set<number>): AttributeEntry[] {
	const result: AttributeEntry[] = [];
	for (const kind of kinds) {
		const pattern = ATTRIBUTE_PATTERNS[kind];
		for (const attr of attributes ?? []) {
			const haystack = kind === 'TEXT' || kind === 'EDTWRD' ? attr.value : attr.value.replace(/'(?:[^']|'')*'/g, "''");
			const match = haystack.match(pattern);
			if (!match) {continue;};
			const quoted = kind === 'TEXT' || kind === 'EDTWRD';
			const full = match[1] !== undefined ? `${kind}(${quoted ? `'${match[1]}'` : match[1].trim()})` : kind;
			// An edit word's blanks are its digit positions, which a button's text would collapse.
			const shown = kind === 'EDTWRD' ? full.replace(/ /g, '·') : full;
			const label = shown.length > ATTRIBUTE_LABEL_MAX ? shown.slice(0, ATTRIBUTE_LABEL_MAX - 1) + '…' : shown;
			result.push({ kind, label, active: isItemDisplayed(attr.indicators, activeIndicators), title: full });
			break;
		};
	};
	return result;
};

/** Reads whichever of the four spacing keywords are actually set on an item, for the preview's own
 * spacing row — same keywords editSpacing itself edits. Unlike readKeywordValue, this also reports
 * whether each one is currently indicator-active (true when the keyword carries no indicator
 * condition of its own), so the client can render it lit/unlit exactly like the Indicators row. */
function readSpacingEntries(attributes: PrtfAttribute[] | undefined, keywords: readonly string[], activeIndicators: Set<number>): { keyword: string; value: number; active: boolean }[] {
	const result: { keyword: string; value: number; active: boolean }[] = [];
	for (const keyword of keywords) {
		const attr = (attributes ?? []).find(a => keywordPattern(keyword).test(a.value));
		const match = attr?.value.match(keywordPattern(keyword));
		if (!attr || !match) {continue;};
		result.push({ keyword, value: Number(match[1]), active: isItemDisplayed(attr.indicators, activeIndicators) });
	};
	return result;
};

function itemSpacing(attributes: PrtfAttribute[] | undefined, activeIndicators: Set<number>): { keyword: string; value: number; active: boolean }[] {
	return readSpacingEntries(attributes, SPACING_KEYWORDS, activeIndicators);
};

/** See PageItem.flags. `ownIndicators` is the field/constant's own visibility condition (undefined
 * for a constant, which — unlike a field — can only be conditioned per-keyword, never as a whole). */
function itemFlags(ownIndicators: PrtfIndicator[] | undefined, attributes: PrtfAttribute[] | undefined, spacing: { keyword: string }[]): { indicators: boolean; spacing: boolean; attributes: boolean } {
	return {
		indicators: (ownIndicators?.length ?? 0) > 0 || (attributes ?? []).some(attr => (attr.indicators?.length ?? 0) > 0),
		spacing: spacing.length > 0,
		attributes: findTextKeyword(attributes) !== undefined
			|| getColor(attributes) !== undefined
			|| hasUnderline(attributes)
			|| hasHighlight(attributes, undefined)
			|| parseEdtcde(attributes) !== undefined
			|| parseEdtwrd(attributes) !== undefined
	};
};

/**
 * Whether a field/constant/keyword's own indicator conditioning (AND groups, OR'd alternatives —
 * see groupIndicatorsByCondition) is satisfied under `activeIndicators` — the set of indicator
 * numbers currently simulated "on" ("Indicators" toolbar toggle). An empty set (simulation off, or
 * an overlaid/background layer, which never reacts to the live toggle) produces a deterministic
 * resting state: unconditioned and explicitly-negated ("NOT") items show, plain positive
 * conditions don't — mathematically identical to a "treat every indicator as off"
 * rule (`activeIndicators.has(n) === active` reduces to `!active` when the set is empty), so one
 * parameter covers both "not simulating" and "simulating with nothing turned on" without needing a
 * separate boolean.
 */
function isItemDisplayed(indicators: PrtfIndicator[] | undefined, activeIndicators: Set<number>): boolean {
	if (!indicators || indicators.length === 0) {return true;};
	const satisfies = (ind: PrtfIndicator) => activeIndicators.has(ind.number) === ind.active;
	return groupIndicatorsByCondition(indicators).some(group => group.every(satisfies));
};

/**
 * Every indicator number referenced anywhere across the given records — each field/constant's own
 * `indicators`, plus every one of its attributes' own (a keyword can be conditioned independently
 * of the item it's on), plus each record's own record-level attributes (e.g. a record-level
 * SKIPB/SPACEB/SPACEA/SKIPA/HIGHLIGHT conditioned on an indicator, with no field/constant of its
 * own to hang off of) — sorted, for the "Indicators" toolbar's per-number toggle buttons.
 * `PrtfRecord` itself has no `indicators` field (unlike DSPF), but its `attributes` entries each
 * carry their own, same as a field/constant's.
 */
function collectIndicatorNumbers(elements: PrtfElement[], recordNames: string[]): number[] {
	const numbers = new Set<number>();
	const addAll = (indicators: PrtfIndicator[] | undefined) => {
		for (const ind of indicators ?? []) {numbers.add(ind.number);};
	};
	for (const el of elements) {
		if ((el.kind === 'field' || el.kind === 'constant') && recordNames.includes(el.recordname)) {
			addAll(el.indicators);
			for (const attr of el.attributes ?? []) {addAll(attr.indicators);};
		};
		if (el.kind === 'record' && recordNames.includes(el.name)) {
			for (const attr of el.attributes ?? []) {addAll(attr.indicators);};
		};
		// File-level SKIPB/SKIPA applies to every record (see positionRecordEntry) — not scoped to
		// recordNames the way a record's own attributes are, so a conditioned one always needs its
		// indicator listed here, regardless of which record is currently being previewed.
		if (el.kind === 'file') {
			for (const attr of el.attributes ?? []) {addAll(attr.indicators);};
		};
	};
	return [...numbers].sort((a, b) => a - b);
};

/**
 * Placeholder character for a field, following the SDA/DFU convention: numeric fields print as a
 * run of '6's, everything else (character, date/time/timestamp) as a run of 'O's (for
 * "output-capable"). Real print data is only known at run time, so this is a stand-in for "a
 * field goes here" — the actual field name is available on hover instead.
 */
function fieldPlaceholderChar(type: string | undefined): string {
	return type === 'S' || type === 'F' ? '6' : 'O';
};


function fieldPlaceholderText(field: PrtfField, activeAttributes: PrtfAttribute[]): string {
	// A referenced field not resolved yet: its length isn't known, so a one-character marker shows
	// where it goes — unless its own length column gives the length.
	if (field.reference === 'pending' && !hasCodedLength(field.refOverrides)) {
		return '?';
	};
	const edited = editedNumericPlaceholder(field, activeAttributes);
	if (edited) {return edited;};
	const len = Math.max(field.length ?? 0, 0);
	return fieldPlaceholderChar(field.type).repeat(len);
};

/** Strips a quoted constant literal's surrounding quotes — mirrors the parser's own stripping. */
function stripQuotes(rawName: string): string {
	return rawName.length >= 2 && rawName.startsWith("'") && rawName.endsWith("'")
		? rawName.slice(1, -1)
		: rawName;
};

/**
 * The canonical keyword name (DATE/TIME/PAGNBR) for a constant's raw, non-literal "name" text —
 * same recognized set as systemKeywordPlaceholder, but returning the keyword itself rather than
 * its printed placeholder. A non-literal constant's raw text is the whole keyword-zone line it was
 * coded on, which can carry another keyword right after it on the same line (e.g. "PAGNBR
 * EDTCDE(Y)" — see systemKeywordPlaceholder's own doc comment); this strips that down to just the
 * name worth showing in the selection status line. Undefined for anything unrecognized (a
 * malformed/unrecognized bare keyword) — safer to fall back to the generic "1 constant selected"
 * there than show a raw, possibly garbled string.
 */
function systemKeywordName(rawName: string): string | undefined {
	const upper = rawName.toUpperCase();
	if (upper === 'DATE' || upper.startsWith('DATE(') || upper.startsWith('DATE ')) {return 'DATE';};
	if (upper === 'TIME' || upper.startsWith('TIME(') || upper.startsWith('TIME ')) {return 'TIME';};
	if (upper === 'PAGNBR' || upper.startsWith('PAGNBR ')) {return 'PAGNBR';};
	return undefined;
};


/**
 * Placeholder text for a constant. A bare DATE/TIME/PAGNBR keyword (no quoted literal — see
 * "Constant fields in printer files" in the DDS reference) prints a system-supplied value at run
 * time; approximate that with a representative pattern instead of showing nothing. PAGNBR's own
 * EDTCDE (if any — the only one of the three DDS lets you edit this way) further shapes that
 * pattern's width, same "worst case" convention as a numeric field's own edited placeholder.
 * @param activeAttributes - The constant's own attributes, already filtered to whichever are
 *   currently indicator-active — see editedNumericPlaceholder's own doc comment.
 */
function constantPlaceholderText(constant: PrtfConstant, activeAttributes: PrtfAttribute[]): string {
	for (const attr of activeAttributes) {
		const placeholder = systemKeywordPlaceholder(attr.value, getDateSeparator());
		if (placeholder) {
			const isPagnbr = /^PAGNBR\b/i.test(attr.value.trim());
			return (isPagnbr && editedPagnbrPlaceholder(activeAttributes)) || placeholder;
		};
	};
	return stripQuotes(constant.name);
};

/** True when the field/constant's own attributes carry the (parameter-less) UNDERLINE keyword. */
function hasUnderline(attributes: PrtfAttribute[] | undefined): boolean {
	return (attributes ?? []).some(attr => /\bUNDERLINE\b/i.test(attr.value));
};

/** True when the record-level attributes carry ENDPAGE — an unconditional page eject right after
 * that record prints, regardless of the overflow/page-length threshold (see "ENDPAGE (End Page)
 * keyword in printer files" in the DDS reference). */
function hasEndPage(attributes: PrtfAttribute[] | undefined): boolean {
	return (attributes ?? []).some(attr => /\bENDPAGE\b/i.test(attr.value));
};

/**
 * Maps COLOR's named-color parameter (see "COLOR (Color) keyword in printer files" in the DDS
 * reference) to a legible CSS color for the preview. YLW renders as a darker gold rather than
 * pure yellow — real yellow ink is barely legible on white paper too, and an unreadable preview
 * isn't a useful one. The RGB/CMYK/CIELAB/Highlight color models are device-calibrated numeric
 * values with no simple mapping, so a field using one of those just renders in the default color,
 * same scope boundary as EDTCDE's user-defined edit codes (5-9).
 */
export const COLOR_NAMES: Record<string, string> = {
	BLK: '#000000', BLU: '#0000ee', BRN: '#8b4513', GRN: '#008000',
	PNK: '#ff69b4', RED: '#e00000', TRQ: '#00a0a0', YLW: '#b8960c',
};

function getColor(attributes: PrtfAttribute[] | undefined): string | undefined {
	for (const attr of attributes ?? []) {
		const match = attr.value.match(/\bCOLOR\(\s*([A-Z]{3})\s*\)/i);
		if (match) {return COLOR_NAMES[match[1].toUpperCase()];};
	};
	return undefined;
};

/**
 * True when the field/constant carries HIGHLIGHT, or its owning record does — HIGHLIGHT is a
 * record- or field-level keyword only (per IBM's DDS reference for printer files; not valid at
 * file level, unlike some other appearance keywords), and a record-level one applies to every
 * field in that record.
 */
function hasHighlight(itemAttributes: PrtfAttribute[] | undefined, recordAttributes: PrtfAttribute[] | undefined): boolean {
	const carries = (attrs: PrtfAttribute[] | undefined) => (attrs ?? []).some(attr => /\bHIGHLIGHT\b/i.test(attr.value));
	return carries(itemAttributes) || carries(recordAttributes);
};

/**
 * Builds a one-line column ruler: the 1-based column number, right-aligned so its last digit
 * lands exactly on that column, every 5 columns — blank everywhere else. Used by the "Ruler"
 * toggle, alongside a matching row-number gutter, so a field/constant's Line/Position can be read
 * straight off the page without hovering it (part of what the "+ Constant"/"+ Field" placing
 * mode and drag already report via the cursor, but useful to see at a glance too).
 */
export function buildColumnRuler(cols: number): string {
	const chars = new Array(cols).fill(' ');
	for (let col = 5; col <= cols; col += 5) {
		const label = String(col);
		const start = col - label.length;
		for (let i = 0; i < label.length; i++) {
			if (start + i >= 0) {chars[start + i] = label[i];};
		};
	};
	return chars.join('');
};

/**
 * Builds the page's character grid: a `rows`-length array of `cols`-wide strings, with each
 * item's text written starting at its (row, col) — 1-based, as coded in DDS — clipped at the page
 * boundary rather than wrapping, so the preview honestly shows what does and doesn't fit at the
 * configured page size.
 */
export function buildPageGrid(rows: number, cols: number, items: PageItem[]): string[] {
	const grid: string[][] = Array.from({ length: rows }, () => Array(cols).fill(' '));

	for (const item of items) {
		const r = item.row - 1;
		if (r < 0 || r >= rows) {continue;}
		for (let i = 0; i < item.text.length; i++) {
			const c = item.col - 1 + i;
			if (c < 0 || c >= cols) {continue;}
			grid[r][c] = item.text[i];
		};
	};

	return grid.map(line => line.join(''));
};

/**
 * Parallel grid to buildPageGrid's, holding the index (into `items`) of whichever item owns each
 * cell (undefined where no item covers it) — used to attribute hover titles and click-to-navigate
 * to the right item without re-deriving it from the plain char grid.
 */
export function buildOwnerGrid(rows: number, cols: number, items: PageItem[]): (number | undefined)[][] {
	const grid: (number | undefined)[][] = Array.from({ length: rows }, () => Array(cols).fill(undefined));

	items.forEach((item, index) => {
		const r = item.row - 1;
		if (r < 0 || r >= rows) {return;}
		for (let i = 0; i < item.text.length; i++) {
			const c = item.col - 1 + i;
			if (c < 0 || c >= cols) {continue;}
			grid[r][c] = index;
		};
	});

	return grid;
};

/**
 * Every item (index into `items`) covering each cell, in `items`' own array order — a superset of
 * buildOwnerGrid, which only keeps the last one (whichever currently renders/is clickable there).
 * Two or more fields/constants can legitimately share the same Line/Position in real DDS — most
 * often each conditioned on a different indicator, so only one of them actually prints at a time —
 * and buildOwnerGrid's own "last wins" rule would otherwise leave every other one permanently
 * unreachable by click. Used to mark such a cell (see PageItem.overlay filtering in
 * renderLineHtml) and let a repeated click on it cycle through the rest of the stack instead of
 * only ever reselecting the same top item.
 */
export function buildStackGrid(rows: number, cols: number, items: PageItem[]): number[][][] {
	const grid: number[][][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => []));

	items.forEach((item, index) => {
		const r = item.row - 1;
		if (r < 0 || r >= rows) {return;}
		for (let i = 0; i < item.text.length; i++) {
			const c = item.col - 1 + i;
			if (c < 0 || c >= cols) {continue;}
			grid[r][c].push(index);
		};
	});

	return grid;
};

/** Builds one field's PageItem — shared by the single-record and composed-sequence collectors.
 * `rowOverride`/`forceFlowFlag` let a composed render supply a row from its own running
 * simulation instead of the field's own (isolated-record) resolved `row`. `activeIndicators`
 * (empty when indicator simulation is off, or for an overlaid/background layer) filters the
 * field's own attributes down to whichever are currently indicator-active before deriving
 * TEXT/UNDERLINE/COLOR/HIGHLIGHT/EDTCDE from them — a conditionally-applied keyword is gated
 * independently of the field's own visibility (already decided by the caller before this is
 * called at all). */
function buildFieldPageItem(field: PrtfField, rowOverride: number | undefined, forceFlowFlag: boolean | undefined, recordAttributes: PrtfAttribute[] | undefined, activeIndicators: Set<number>): PageItem | undefined {
	const row = rowOverride ?? field.row;
	if (row === undefined || field.column === undefined) {return undefined;};

	const activeAttributes = (field.attributes ?? []).filter(attr => isItemDisplayed(attr.indicators, activeIndicators));
	const textDescription = findTextKeyword(activeAttributes);
	const flowPositioned = forceFlowFlag ?? (field.positionSource === 'flow');
	const title = [
		textDescription ? `${field.name} — ${textDescription}` : field.name,
		flowPositioned ? '(flow-positioned; drag adjusts SPACEB)' : '',
		'— right-click to edit SKIPB/SPACEB/SPACEA/SKIPA'
	].filter(Boolean).join(' ');
	const spacing = itemSpacing(field.attributes, activeIndicators);
	return {
		row, col: field.column, text: fieldPlaceholderText(field, activeAttributes), title, lineIndex: field.lineIndex,
		kind: 'field', name: field.name, length: field.length, decimals: field.decimals,
		reference: field.reference,
		barcode: findBarcode(activeAttributes, () => true, field.length ?? fieldPlaceholderText(field, activeAttributes).length, programValueState.uom),
		underline: hasUnderline(activeAttributes), flowPositioned,
		bold: hasHighlight(activeAttributes, recordAttributes), color: getColor(activeAttributes),
		spacing, flags: itemFlags(field.indicators, field.attributes, spacing),
		attrs: readAttributeEntries(field.attributes, ITEM_ATTRIBUTE_KINDS, activeIndicators)
	};
};

/** Builds one constant's PageItem — see buildFieldPageItem. */
function buildConstantPageItem(constant: PrtfConstant, rowOverride: number | undefined, forceFlowFlag: boolean | undefined, recordAttributes: PrtfAttribute[] | undefined, activeIndicators: Set<number>): PageItem {
	const row = rowOverride ?? constant.row;
	const activeAttributes = (constant.attributes ?? []).filter(attr => isItemDisplayed(attr.indicators, activeIndicators));
	const flowPositioned = forceFlowFlag ?? (constant.positionSource === 'flow');
	const title = [
		findTextKeyword(activeAttributes),
		flowPositioned ? '(flow-positioned; drag adjusts SPACEB)' : '',
		'— right-click to edit SKIPB/SPACEB/SPACEA/SKIPA'
	].filter(Boolean).join(' ');
	const spacing = itemSpacing(constant.attributes, activeIndicators);
	const isLiteral = constant.name === '' || isLiteralConstantValue(constant.name);
	return {
		row, col: constant.column, text: constantPlaceholderText(constant, activeAttributes), title, lineIndex: constant.lineIndex,
		kind: 'constant', name: isLiteral ? undefined : systemKeywordName(constant.name),
		barcode: findBarcode(activeAttributes, () => true, constantPlaceholderText(constant, activeAttributes).length, programValueState.uom),
		underline: hasUnderline(activeAttributes), flowPositioned,
		bold: hasHighlight(activeAttributes, recordAttributes), color: getColor(activeAttributes),
		spacing, flags: itemFlags(undefined, constant.attributes, spacing),
		attrs: readAttributeEntries(constant.attributes, ITEM_ATTRIBUTE_KINDS, activeIndicators)
	};
};

/**
 * One-line summary of whatever's currently selected on the page — name, size and position for a
 * field, or "1 constant selected" plus position/width for a constant, shown above the toolbar's
 * action buttons. Empty when nothing's selected.
 */
function buildSelectionLabel(item: PageItem | undefined): string {
	if (!item) {return '';};
	const place = item.afpPosition ? item.afpPosition.text : `Pos= ${item.row}, ${item.col}`;
	if (item.kind === 'constant') {
		// A bare system-keyword constant (DATE/TIME/PAGNBR) has a real name worth showing, same as
		// a field — a plain literal constant doesn't (its DDS "name" is just its own printed text).
		return item.name
			? `${item.name} — ${place}, width ${item.text.length}`
			: `1 constant selected — ${place}, width ${item.text.length}`;
	};
	// Whether a referenced field still depends on the field it refers to
	const reference = item.reference === 'pending' ? ' — referenced, not resolved'
		: item.reference === 'defined' ? ' — referenced, defined here'
		: item.reference === 'resolved' ? ' — referenced, resolved'
		: '';
	if (item.reference === 'pending' && !item.length) {
		// Its length isn't known until it's resolved
		return `${item.name} — ${place}${reference}`;
	};
	const size = item.decimals ? `${item.length},${item.decimals}` : `${item.length}`;
	return `${item.name} (${size}) — ${place}${reference}`;
};

/**
 * Collects the visible (row, col, text) items for one record: fields and constants with a
 * resolved absolute position, skipping program-to-system fields (usage `P` — they never print)
 * and anything indicator-conditioned off under `activeIndicators` (see isItemDisplayed).
 * Delegates to positionRecordEntry (below) rather than reading each item's own pre-resolved
 * `row`/`column` directly — a flow-mode record needs a *fresh* SPACEB/SPACEA/SKIPB/SKIPA
 * simulation to reflect the current simulated indicator state (a conditioned spacing keyword
 * shouldn't contribute when its own condition isn't met), not the static resolution
 * resolveFlowModePositions computed once at parse time assuming everything unconditionally
 * applies.
 */
/**
 * The values saved for the program fields of the source being previewed, and its unit: what
 * POSITION, BOX and LINE measures from a program field (&FIELD) are drawn with (see
 * valuesOfRecord). Set by the preview when it loads a source's page setup, or they change.
 */
const programValueState: { saved: ProgramValues; uom: string } = { saved: {}, uom: DEFAULT_UOM };

/** The page's lines and characters an inch, which a bar code's size in inches is drawn with (see
 * barcodeHtml). Set with the page setup, like programValueState's unit. */
const pageScaleState = { lpi: DEFAULT_LPI, cpi: DEFAULT_CPI };

/** The values a record's program fields are drawn with: saved ones, else examples. */
function valuesOfRecord(elements: PrtfElement[], recordName: string): { values: ProgramValues; examples: string[] } {
	return recordProgramValues(programFieldsOfRecord(elements, recordName), programValueState.saved, programValueState.uom);
};

export function collectPageItems(elements: PrtfElement[], recordName: string, activeIndicators: Set<number> = new Set()): PageItem[] {
	const record = elements.find((el): el is PrtfRecord => el.kind === 'record' && el.name === recordName);
	if (!record) {return [];};
	return positionRecordEntry(elements, record, 0, false, activeIndicators).items;
};

/** One entry in a composed multi-record sequence: a record format, repeated `repeat` times. */
export interface SequenceEntry {
	recordName: string;
	repeat: number;
	/** Re-render this record's content at the top of every subsequent page created while
	 * composing (via overflow or ENDPAGE) — the common "page header repeats automatically" report
	 * pattern, without needing a manual entry per page. */
	repeatOnPageBreak?: boolean;
};

/**
 * Positions one record format's worth of items starting at `startLine`, and reports the "current
 * line" handed off to whatever comes next — the shared logic behind both collectComposedPageItems
 * (a whole sequence) and collectPageItemsWithOverlay (just two: the overlay, then the active
 * record), so the two stay in exact agreement about how records chain onto one page.
 *
 * A flow-mode record format (no explicit Line anywhere) is re-simulated fresh via
 * simulateRecordFlow, including its own trailing SPACEA/SKIPA — which resolveFlowModePositions
 * deliberately skips for a record previewed in isolation, since there's nothing "next" to feed
 * there.
 *
 * An explicit-mode record format renders at its own fixed absolute rows regardless of where it
 * sits in the chain — real DDS Line/Position is genuinely absolute, and (per
 * prtf-edit.validation.ts) an explicit-mode record can't carry a record-level SPACEA/SKIPA to
 * begin with, so there's no real DDS "current line" contribution to take from it. Real DDS would
 * happily let whatever comes next overlap it if that next record's own keywords don't account for
 * its height (a genuine report-design pitfall). This positioning, though, advances the handed-off
 * line to just past the highest row the explicit-mode record actually used — a convenience for the
 * common header/detail/total layout, which would otherwise need every following flow-mode entry to
 * hand-code a matching SKIPB. A following flow-mode entry's own SKIPB/SPACEB, if it has one, still
 * takes precedence over this default (see simulateRecordFlow) — this only supplies a starting
 * point when the entry doesn't specify one itself.
 * @param elements - The full parsed document
 * @param record - The record format to position
 * @param startLine - The "current line" coming in from whatever was positioned before it
 * @param tagOverlay - True to mark every resulting item PageItem.overlay (dimmed, non-interactive)
 * @param activeIndicators - Currently-simulated-on indicator numbers (empty = simulation off, or
 *   an overlaid/background layer — see isItemDisplayed). Items conditioned off are excluded
 *   *before* flow simulation runs, not just from the rendered result — a hidden field/constant's
 *   own SKIPB/SPACEB/SPACEA/SKIPA shouldn't contribute to the running line either, matching real
 *   DDS (a conditioned-off element's whole line, spacing included, doesn't execute). What remains
 *   is passed to simulateRecordFlow with a per-*attribute* gate too, so a keyword conditioned
 *   more narrowly than its own (already-visible) item — e.g. a SPACEA on its own separately
 *   conditioned continuation line — is still resolved correctly on its own terms.
 */
function positionRecordEntry(
	elements: PrtfElement[],
	record: PrtfRecord,
	startLine: number,
	tagOverlay: boolean,
	activeIndicators: Set<number>
): { items: PageItem[]; endLine: number } {
	const isAttributeActive = (attr: PrtfAttribute) => isItemDisplayed(attr.indicators, activeIndicators);
	const allItems = elements
		.filter((el): el is PrtfField | PrtfConstant => (el.kind === 'field' || el.kind === 'constant') && el.recordname === record.name)
		.filter(el => isItemDisplayed(el.indicators, activeIndicators))
		.sort((a, b) => a.lineIndex - b.lineIndex);

	const items: PageItem[] = [];
	let currentLine = startLine;
	const tag = (item: PageItem): PageItem => tagOverlay ? { ...item, overlay: true } : item;

	// Placed with POSITION (AFPDS): at an exact place on the page, outside the character grid and
	// its line-by-line flow; it doesn't move the current line either. One whose place comes from
	// a program field can't be drawn (it stays in the AFPDS warning).
	const recordItems: (PrtfField | PrtfConstant)[] = [];
	const { values } = valuesOfRecord(elements, record.name);
	for (const item of allItems) {
		const position = findPosition(item.attributes ?? [], isAttributeActive, values);
		if (position === undefined) {
			recordItems.push(item);
			continue;
		};
		if (position === 'program' || (item.kind === 'field' && item.programToSystem)) {continue;};
		const built = item.kind === 'field'
			? buildFieldPageItem({ ...item, column: 0 }, 0, false, record.attributes, activeIndicators)
			: buildConstantPageItem({ ...item, column: 0 }, 0, false, record.attributes, activeIndicators);
		const font = findFont(item.attributes ?? [], isAttributeActive) ?? findFont(record.attributes ?? [], isAttributeActive);
		if (built) {items.push(tag({ ...built, afpPosition: position, afpFont: font }));};
	};
	if (recordItems.length === 0) {return { items, endLine: startLine };};

	if (recordItems.every(item => item.positionSource !== 'explicit')) {
		// A file-level SKIPB/SKIPA (the only two spacing keywords valid at that level) applies
		// before/after *every* record format in the file, per IBM's DDS reference — not a one-time
		// page-boundary event. Deliberately left out of the preview's own simulation, though: it's
		// an *absolute* jump/reset, so folding it in here would reset every record format back to
		// the same fixed line regardless of `startLine` — collapsing a composed sequence onto a
		// single line, and defeating "Repeat"'s tiling (each tile re-simulates from a later
		// startLine, which the file's own SKIPB would just override back to the same row every
		// time, making every tile after the first identical to it). The preview's whole point is
		// showing how a record's *own* fields/keywords lay out and chain together; the file's own
		// SKIPB/SKIPA is shown separately, as its own row of buttons above the page.
		const { rows, endLine } = simulateRecordFlow(record, recordItems, startLine, isAttributeActive);
		for (const item of recordItems) {
			const row = rows.get(item.lineIndex);
			if (row === undefined) {continue;};
			if (item.kind === 'field') {
				if (item.programToSystem) {continue;};
				const built = buildFieldPageItem(item, row, true, record.attributes, activeIndicators);
				if (built) {items.push(tag(built));};
			} else {
				items.push(tag(buildConstantPageItem(item, row, true, record.attributes, activeIndicators)));
			};
		};
		currentLine = endLine;
	} else {
		for (const item of recordItems) {
			if (item.kind === 'field') {
				if (item.programToSystem) {continue;};
				const built = buildFieldPageItem(item, undefined, undefined, record.attributes, activeIndicators);
				if (built) {
					items.push(tag(built));
					// +1: the default handoff is the line *after* the highest one this record
					// used, not that same line again.
					currentLine = Math.max(currentLine, built.row + 1);
				};
			} else {
				const built = buildConstantPageItem(item, undefined, undefined, record.attributes, activeIndicators);
				items.push(tag(built));
				currentLine = Math.max(currentLine, built.row + 1);
			};
		};
	};

	// Every item's FONT (its own, else its record's): drawn in it on a page that prints with
	// fonts (see renderLineHtml); an item placed with POSITION has it already
	const fontOf = new Map(allItems.map(el => [el.lineIndex, findFont(el.attributes ?? [], isAttributeActive) ?? findFont(record.attributes ?? [], isAttributeActive)]));
	const withFonts = items.map(item => item.afpFont || !fontOf.get(item.lineIndex) ? item : { ...item, afpFont: fontOf.get(item.lineIndex) });
	return { items: withFonts, endLine: currentLine };
};

/**
 * Composes several record formats (and repeats of the same one — e.g. a header, several detail
 * rows, a total) onto one or more pages, in the given order, chaining each entry's "current line"
 * (via positionRecordEntry) into the next — and, when that line would exceed `overflowLine` (the
 * configured page length — a DDS Line number is inherently page-relative, 1 to PAGESIZE, not a
 * number that keeps growing across pages, so this genuinely models it, not just a display
 * convenience), rolling the next instance onto a fresh page instead. An `ENDPAGE` record forces
 * that same roll-over unconditionally, right after it prints, regardless of the threshold.
 *
 * A single record instance's own content is never split across two pages — if positioning it
 * where the page currently stands would overflow, and the page isn't already empty, the whole
 * instance restarts fresh at the top of the next page instead. (If it's still too tall to fit on
 * an empty page, it prints anyway, spilling past the configured boundary — a real design issue in
 * that case, not something to silently paper over.)
 *
 * An entry with `repeatOnPageBreak` becomes a "standing header": once its own turn in the
 * sequence has been positioned, every *later* page break (from overflow or ENDPAGE, triggered by
 * anything in the rest of the sequence) re-renders its content at the top of the new page first,
 * before whatever caused the break continues — the common "page header repeats automatically"
 * pattern, without a manual sequence entry per page.
 * @param elements - The full parsed document
 * @param sequence - The ordered, repeat-counted record formats to compose
 * @param overflowLine - The page length (OVRFLW/PAGESIZE) to roll over at
 * @param activeIndicators - Currently-simulated-on indicator numbers — see positionRecordEntry.
 * @param onPlaced - Told of each record printed, and on which page: its BOX and LINE go on that
 *   page (see composedRecordPages), even for a record with no fields at all
 */
export function collectComposedPageItems(elements: PrtfElement[], sequence: SequenceEntry[], overflowLine: number, activeIndicators: Set<number> = new Set(), onPlaced?: (record: PrtfRecord, page: number) => void): PageItem[] {
	const items: PageItem[] = [];
	const records = elements.filter((el): el is PrtfRecord => el.kind === 'record');
	const pageLength = Math.max(1, Math.floor(overflowLine) || 1);
	let currentLine = 0;
	let currentPage = 1;
	const standingHeaders: PrtfRecord[] = [];

	const startNewPage = (): void => {
		currentPage += 1;
		currentLine = 0;
		for (const header of standingHeaders) {
			const result = positionRecordEntry(elements, header, currentLine, false, activeIndicators);
			for (const item of result.items) {items.push({ ...item, page: currentPage });};
			onPlaced?.(header, currentPage);
			currentLine = result.endLine;
		};
	};

	for (const entry of sequence) {
		const record = records.find(r => r.name === entry.recordName);
		if (!record) {continue;};

		const repeatCount = Math.max(1, Math.floor(entry.repeat) || 1);
		for (let i = 0; i < repeatCount; i++) {
			let result = positionRecordEntry(elements, record, currentLine, false, activeIndicators);
			const highestRow = Math.max(currentLine, result.endLine - 1, ...result.items.map(it => it.row));

			if (highestRow > pageLength && currentLine > 0) {
				// Would overflow the current (non-empty) page — start this instance fresh at the
				// top of a new one instead of letting it spill across the page boundary.
				startNewPage();
				result = positionRecordEntry(elements, record, currentLine, false, activeIndicators);
			};

			for (const item of result.items) {items.push({ ...item, page: currentPage });};
			onPlaced?.(record, currentPage);
			currentLine = result.endLine;

			if (hasEndPage(record.attributes)) {startNewPage();};
		};

		// Registered only after this entry's own occurrence is positioned — that occurrence
		// already covers "the header prints where it's declared in the sequence"; only *later*
		// page breaks should trigger the automatic repeat.
		if (entry.repeatOnPageBreak && !standingHeaders.includes(record)) {
			standingHeaders.push(record);
		};
	};

	return items;
};

/**
 * The pages each record of a composed sequence prints on (see collectComposedPageItems), once
 * per record and page: BOX and LINE are measured from the page's corner, so a record printed
 * twice on a page draws them in the same place.
 */
export function composedRecordPages(elements: PrtfElement[], sequence: SequenceEntry[], overflowLine: number, activeIndicators: Set<number> = new Set()): { record: PrtfRecord; page: number }[] {
	const placed: { record: PrtfRecord; page: number }[] = [];
	collectComposedPageItems(elements, sequence, overflowLine, activeIndicators, (record, page) => {
		if (!placed.some(p => p.record === record && p.page === page)) {placed.push({ record, page });};
	});
	return placed;
};

/**
 * How far down the page an overlay pushes the active record's own row-0 baseline — i.e. the
 * offset collectPageItemsWithOverlay (below) silently adds to every one of the active record's
 * flow-mode rows when the overlay record is declared *earlier* in the DDS source (see that
 * function's own doc comment: whichever record comes first in source order is chained first,
 * regardless of which one is "active"). Used to translate a page-absolute drop row from a drag
 * back into the record-local row moveElement/resolveFlowModeMove actually reason about — both
 * always simulate a record's own flow positions in isolation, starting at row 0, with no notion of
 * an overlay. Without this, dragging an active flow-mode item horizontally only (no intended row
 * change) while an earlier-declared overlay is active would still read as a row change of exactly
 * this offset, and silently write a bogus SPACEB(n) for it.
 * Zero whenever there's no overlay active, or the active record is the one chained first (its own
 * row-0 baseline already lands on page row 0/1, no translation needed).
 */
export function resolveOverlayRowOffset(
	elements: PrtfElement[],
	recordName: string,
	overlayRecordName: string | undefined
): number {
	if (!overlayRecordName) {return 0;};
	const records = elements.filter((el): el is PrtfRecord => el.kind === 'record');
	const activeRecord = records.find(r => r.name === recordName);
	const overlayRecord = records.find(r => r.name === overlayRecordName);
	if (!activeRecord || !overlayRecord || activeRecord.lineIndex <= overlayRecord.lineIndex) {return 0;};

	// Mirrors collectPageItemsWithOverlay's own firstResult below: the overlay record, chained
	// first, always renders at the resting indicator state.
	return positionRecordEntry(elements, overlayRecord, 0, true, new Set<number>()).endLine;
};

/**
 * Positions the active and overlaid records the way they'd actually print together — via the
 * same chaining positionRecordEntry uses for a composed sequence — so switching which one you're
 * editing doesn't change how they line up. Whichever record is declared *earlier* in the DDS
 * source is chained first regardless of which one is "active": previewing CABECERA with DETALLE
 * overlaid still shows DETALLE below CABECERA's content, exactly as previewing DETALLE with
 * CABECERA overlaid does — not DETALLE restarting at line 1 just because it's the one playing
 * overlay this time. Ownership of a shared cell, though, always goes to the active record's items
 * — they're appended last regardless of which record was positioned first, so dragging is never
 * shadowed by the read-only overlay layer.
 *
 * The overlaid (background) record always renders at the indicator resting state — an empty
 * `activeIndicators` set — never the live simulated one, regardless of what `activeIndicators`
 * itself is; only the active record reacts to the "Indicators" toggle.
 * @param activeIndicators - Currently-simulated-on indicator numbers, applied to the *active*
 *   record only.
 */
export function collectPageItemsWithOverlay(
	elements: PrtfElement[],
	recordName: string,
	overlayRecordName: string,
	activeIndicators: Set<number> = new Set(),
	repeatOverlay: boolean = false,
	pageRows: number = DEFAULT_ROWS
): PageItem[] {
	const records = elements.filter((el): el is PrtfRecord => el.kind === 'record');
	const activeRecord = records.find(r => r.name === recordName);
	if (!activeRecord) {return [];};

	const overlayRecord = records.find(r => r.name === overlayRecordName);
	if (!overlayRecord) {return positionRecordEntry(elements, activeRecord, 0, false, activeIndicators).items;};

	const activeIsFirst = activeRecord.lineIndex <= overlayRecord.lineIndex;
	const firstRecord = activeIsFirst ? activeRecord : overlayRecord;
	const secondRecord = activeIsFirst ? overlayRecord : activeRecord;
	const restingIndicators = new Set<number>();
	const firstIndicators = activeIsFirst ? activeIndicators : restingIndicators;
	const secondIndicators = activeIsFirst ? restingIndicators : activeIndicators;

	const firstResult = positionRecordEntry(elements, firstRecord, 0, !activeIsFirst, firstIndicators);
	const secondResult = positionRecordEntry(elements, secondRecord, firstResult.endLine, activeIsFirst, secondIndicators);

	const activeItems = activeIsFirst ? firstResult.items : secondResult.items;

	let overlayItems: PageItem[];
	if (repeatOverlay) {
		// Independent of the active record's own (possibly SKIPB/SPACEB-pushed-way-down) position:
		// tile read-only copies of the overlay record back-to-back from the top of the page, using
		// its own natural flow height as the step, all the way to the bottom — a uniform column
		// reference that's always nearby no matter where the active record ends up, rather than one
		// occurrence chained relative to it (which was confusing: it effectively started wherever
		// the active record's own content began/ended, not at a predictable spot).
		//
		// The one occurrence is simulated just once, from row 1, and every later tile is that same
		// template shifted down by a multiple of its own height — rather than re-simulating the
		// record at each successive starting line, which a record-level SKIPB (an absolute jump,
		// not a relative advance) would silently reset back to the same fixed row every time,
		// making every "tile" after the first identical to it and stopping the loop after just one.
		// Simulated from row 1, not 0: row 0 doesn't exist on a real page, and starting there
		// trips simulateRecordFlow's own "line numbers bottom out at 1" clamp, which inflates the
		// very first step by one — e.g. a record whose only spacing is its own trailing SPACEA(1)
		// genuinely advances by 1 from any real (>=1) starting line, not 2.
		const template = positionRecordEntry(elements, overlayRecord, 1, true, restingIndicators);
		const step = template.endLine - 1;
		overlayItems = template.items.length > 0 && step > 0
			? Array.from(
				{ length: Math.ceil(pageRows / step) },
				(_, tileIndex) => template.items.map(item => ({ ...item, row: item.row + tileIndex * step }))
			  ).flat()
			: [];
	} else {
		overlayItems = activeIsFirst ? secondResult.items : firstResult.items;
	};

	return [...overlayItems, ...activeItems];
};

/**
 * From which page row a double-click switches to the overlaid record — its first row down to the
 * bottom of the page, so anywhere at or below where it starts counts, whether or not it has
 * anything printed there. With "Repeat" the copies tile from the top, so it's the first tile's
 * first row. Undefined when there's no overlay (or it has nothing to show).
 */
function overlayStartRow(items: PageItem[], overlayRecordName: string | undefined): number | undefined {
	if (!overlayRecordName) {return undefined;};
	const rows = items.filter(item => item.overlay).map(item => item.row);
	return rows.length > 0 ? Math.min(...rows) : undefined;
};

/**
 * Finds which record (and, if precise enough, which field/constant line) a source line belongs
 * to — used to keep the preview following the cursor as it moves through the source.
 * @param elements - The document's parsed structure
 * @param lineIndex - Zero-based source line to locate
 */
export function findElementAtLine(elements: PrtfElement[], lineIndex: number): { recordName: string; targetLineIndex?: number } | undefined {
	for (const el of elements) {
		if (el.kind === 'field' && el.lineIndex === lineIndex) {
			return { recordName: el.recordname, targetLineIndex: el.lineIndex };
		};
	};
	for (const el of elements) {
		if (el.kind === 'constant' && lineIndex >= el.lineIndex && lineIndex <= el.lastLineIndex) {
			return { recordName: el.recordname, targetLineIndex: el.lineIndex };
		};
	};
	for (const el of elements) {
		if (el.kind === 'record' && el.endIndex !== undefined && lineIndex >= el.lineIndex && lineIndex <= el.endIndex) {
			return { recordName: el.name };
		};
	};
	return undefined;
};

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
};

/** Renders one grid row as HTML, wrapping each run of cells owned by the same item in a single
 * <span data-line="..." title="...">, so it's individually hoverable/clickable/highlightable. An
 * overlay item (see PageItem.overlay) gets no `data-line` at all — it's a read-only reference
 * layer, dimmed via CSS and inert to every click/drag handler, which all key off that attribute.
 * @param stackLine - This row's slice of buildStackGrid — every item covering each cell, not just
 *   the one buildOwnerGrid picked as the winner. Two or more interactive items sharing a cell (see
 *   buildStackGrid's own doc comment) get a `data-stack` listing all of their line indices, in
 *   cycle order, plus a `pf-stacked` class the client hovers with a dashed outline — repeated
 *   clicks there step through the rest of the stack instead of only ever reaching the top one. */
/** Device types whose printer draws a field in its FONT (typeface and point size). */
const FONT_DEVICE_TYPES = ['*AFPDS', '*AFPDSLINE', '*IPDS'];

/**
 * @param fontCpi - On a page that prints with fonts (AFPDS, IPDS), its CPI: each item with a FONT
 *   is drawn in it, over its own columns (see gridFontHtml). Undefined: all in the page's font.
 */
function renderLineHtml(charLine: string, ownerLine: (number | undefined)[], stackLine: number[][], items: PageItem[], fontCpi?: number): string {
	// The overlay's own (read-only, non-interactive) items never participate in the stack — cycling
	// through them wouldn't select anything real, and they're excluded from data-line for the same
	// reason.
	const interactiveStacks = stackLine.map(cellStack => cellStack.filter(idx => !items[idx].overlay));

	let html = '';
	let i = 0;
	while (i < charLine.length) {
		const owner = ownerLine[i];
		const stack = interactiveStacks[i];
		const stackKey = stack.join(',');
		let j = i + 1;
		while (j < charLine.length && ownerLine[j] === owner && interactiveStacks[j].join(',') === stackKey) {j++;}
		const segment = escapeHtml(charLine.slice(i, j));
		if (owner !== undefined) {
			const item = items[owner];
			const isStacked = !item.overlay && stack.length > 1;
			const content = fontCpi !== undefined ? gridFontHtml(segment, item.afpFont, fontCpi, item.kind === 'field', j - i) : segment;
			html += itemSpanHtml(item, content, isStacked ? stack.map(idx => items[idx]) : undefined);
		} else {
			html += segment;
		};
		i = j;
	};
	return html || '&nbsp;';
};

/**
 * One field's or constant's <span> on the page, with what the script needs to select it, edit its
 * keywords and show its markers — none of it for an overlay item (see renderLineHtml).
 * @param stack - The interactive items sharing its cell, when two or more do (see pf-stacked)
 * @param place - For an item drawn over the grid (POSITION): its inline position style
 */
function itemSpanHtml(item: PageItem, contentHtml: string, stack?: PageItem[], place?: string): string {
	// A bar code: its text stays (unseen), so it's still selected, moved and edited where it is
	if (item.barcode) {contentHtml = `<span class="pf-barcode-text">${contentHtml}</span>${barcodeHtml(item.barcode, item.text)}`;};
	const stackNames = stack ? stack.map(it => it.name ?? it.text).join(', ') : '';
	const baseTitle = item.title ?? '';
	const stackedTitle = stack
		? `${baseTitle ? baseTitle + ' — ' : ''}${stack.length} items share this position (${stackNames}) — click again to cycle through them`
		: baseTitle;
	const barcodeTitle = item.barcode ? barcodeDescription(item.barcode) : '';
	const fullTitle = [stackedTitle, barcodeTitle].filter(Boolean).join('\n');
	const titleAttr = fullTitle ? ` title="${escapeHtml(fullTitle)}"` : '';
	const flowAttr = item.flowPositioned ? ' data-flow="1"' : '';
	const lineAttr = item.overlay ? '' : ` data-line="${item.lineIndex}"`;
	// Placed with POSITION: it isn't dragged (that would rewrite a Line/Position it doesn't have)
	const fixedAttr = item.afpPosition && !item.overlay ? ' data-fixed="1"' : '';
	const stackAttr = stack ? ` data-stack="${stack.map(it => it.lineIndex).join(',')}"` : '';
	const spacingAttr = (!item.overlay && item.spacing && item.spacing.length > 0)
		? ` data-spacing="${escapeHtml(JSON.stringify(item.spacing)).replace(/"/g, '&quot;')}"`
		: '';
	const kindAttr = item.overlay ? '' : ` data-kind="${item.kind}"`;
	const attrsAttr = (!item.overlay && item.attrs && item.attrs.length > 0)
		? ` data-attrs="${escapeHtml(JSON.stringify(item.attrs)).replace(/"/g, '&quot;')}"`
		: '';
	// Only spacing is marked for now — indicators/attributes still computed in item.flags.
	// An arrow says where the spacing lands: ↑ before the item (SKIPB/SPACEB), ↓ after it
	// (SPACEA/SKIPA), ↕ both.
	const spacingBefore = item.spacing?.some(sp => sp.keyword.endsWith('B')) ?? false;
	const spacingAfter = item.spacing?.some(sp => sp.keyword.endsWith('A')) ?? false;
	const flagsLabel = item.overlay ? '' : (spacingBefore && spacingAfter ? '↕' : spacingBefore ? '↑' : spacingAfter ? '↓' : '');
	const flagsAttr = flagsLabel ? ` data-flags="${flagsLabel}"` : '';
	const style = [place, item.color ? `color:${item.color}` : ''].filter(Boolean).join(';');
	const styleAttr = style ? ` style="${style}"` : '';
	const cssClass = [
		'pf-item',
		place ? 'pf-afp-text' : '',
		item.underline ? 'pf-underline' : '',
		item.bold ? 'pf-bold' : '',
		item.overlay ? 'pf-overlay' : '',
		item.reference === 'pending' ? 'pf-ref-pending' : '',
		stack ? 'pf-stacked' : ''
	].filter(Boolean).join(' ');
	return `<span class="${cssClass}"${lineAttr}${fixedAttr}${flowAttr}${stackAttr}${kindAttr}${spacingAttr}${attrsAttr}${flagsAttr}${titleAttr}${styleAttr}>${contentHtml}</span>`;
};

/** A bar code's size, kind and warning, for its tooltip. */
function barcodeDescription(barcode: AfpdsBarcode): string {
	const { width, height } = barcodeInches(barcode);
	const inUnit = (inches: number) => +(programValueState.uom === '*CM' ? inches * 2.54 : inches).toFixed(2);
	const unit = programValueState.uom === '*CM' ? 'cm' : 'in';
	return [
		`Bar code ${barcode.id}${barcode.vertical ? ' (*VRT)' : ''}: ${inUnit(width)} × ${inUnit(height)} ${unit}${barcode.sizeKnown ? '' : ' (approximate)'}`,
		barcode.warning ? `⚠ ${barcode.warning}` : ''
	].filter(Boolean).join('\n');
};

/** A bar code's width and height in inches, as it prints horizontally. */
function barcodeInches(barcode: AfpdsBarcode): { width: number; height: number } {
	const height = 'lines' in barcode.height ? barcode.height.lines / pageScaleState.lpi : barcode.height.inches;
	return { width: barcode.width, height };
};

/**
 * A bar code, drawn where its field starts (its upper left corner, as it prints): bars, or the
 * look of its 2D symbol — not its real pattern, which depends on the data. Its human-readable text
 * under or over the bars. With *VRT it's turned: it runs down the page, to the left of its place.
 * One whose size is a guess is drawn faded.
 */
function barcodeHtml(barcode: AfpdsBarcode, text: string): string {
	const { lpi, cpi } = pageScaleState;
	const { width, height } = barcodeInches(barcode);
	const across = (inches: number) => `calc(${+(inches * cpi).toFixed(4)} * var(--pf-col))`;
	const down = (inches: number) => `calc(${+(inches * lpi).toFixed(4)} * var(--pf-row))`;
	const style = barcode.vertical
		? `width:${across(height)};height:${down(width)};left:calc(-1 * ${across(height)})`
		: `width:${across(width)};height:${down(height)}`;
	const classes = ['pf-barcode', `pf-bc-${barcode.shape}`, barcode.vertical ? 'pf-bc-vertical' : '', barcode.sizeKnown ? '' : 'pf-size-unknown']
		.filter(Boolean).join(' ');
	const finder = '<span class="pf-qr-finder"><span><span></span></span></span>';
	const inner = barcode.shape === 'qr' ? finder.repeat(3) : barcode.shape === 'maxicode' ? '<span class="pf-maxi-eye"></span>' : '';
	const hri = barcode.shape === 'linear' && barcode.hri !== 'none'
		? `<span class="pf-bc-hri pf-bc-hri-${barcode.hri}">${escapeHtml(text.trim())}</span>` : '';
	const warning = barcode.warning ? '<span class="pf-bc-warning">⚠</span>' : '';
	return `<span class="${classes}" style="${style}">${inner}${hri}${warning}</span>`;
};

export class RecordPreviewPanel {
	public static current: RecordPreviewPanel | undefined;

	private readonly panel: vscode.WebviewPanel;
	private elements: PrtfElement[] = [];
	private recordName: string;
	private rows = DEFAULT_ROWS;
	private cols = DEFAULT_COLS;
	/** OVRFLW/page-length threshold for "Compose sequence" pagination (see
	 * collectComposedPageItems) — defaults to `rows`, the common case where overflow falls at the
	 * physical bottom of the page. Not applied outside composition. */
	private overflowLine = DEFAULT_ROWS;
	/** The rest of the page setup (see prtf-edit.page-setup.ts): not drawn yet, kept for the
	 * printer file's own page. */
	private devtype = DEFAULT_DEVTYPE;
	private lpi = DEFAULT_LPI;
	private cpi = DEFAULT_CPI;
	private uom = DEFAULT_UOM;
	/** Whether the page setup shown was saved for this source (otherwise it's the default). */
	private pageSetupSaved = false;
	/** The source whose page setup is applied (see loadPageSetup), as pageSetupSourceKey gives it. */
	private pageSetupKey: string | undefined;
	private highlightLineIndex: number | undefined;
	/** Non-empty when composing several record formats onto one page (see collectComposedPageItems)
	 * instead of previewing a single one — set via the toolbar's sequence editor. */
	private sequence: SequenceEntry[] = [];
	/** A second record shown dimmed behind the active one, as a read-only reference layer while
	 * dragging/editing — e.g. checking a detail row doesn't collide with the header above it.
	 * Not offered while composing a sequence. Reset
	 * (not persisted) whenever the active record changes — createOrShow/syncToLine — so a
	 * stale overlay target from whatever record was active before doesn't silently keep applying
	 * to the new one; same reasoning as activeIndicators' own reset. */
	private overlayRecordName: string | undefined;
	/** When true, tiles additional read-only copies of the overlay record further down the page
	 * (stacked using its own natural SPACEB/SKIPB/SPACEA/SKIPA height), so a reference copy stays
	 * visible even once the active record's own SKIPB/SPACEB has pushed it far down. No effect when
	 * overlayRecordName is unset. Not reset on record switch — like showRuler, it's a display
	 * preference, harmless while there's no overlay target to apply it to. */
	private overlayRepeat = false;
	/** Tracks the "Focus" toggle purely to relabel the button on the next render — the real state
	 * lives in VS Code's own maximized-editor-group flag (see toggleFocusMode), which this only
	 * reflects for toggles made through this button. */
	private focusModeActive = false;
	/** Tracked so a later full re-render (e.g. from a source edit) doesn't silently turn the ruler
	 * back off — toggling it doesn't otherwise need a re-render at all, since it's pure CSS. */
	private showRuler = false;
	/** "Fit to Screen" toggle — scales the whole page down (or up) to fit within the webview's own
	 * visible area, so a record whose content sits far down the page (beyond what fits on screen at
	 * 100%) doesn't require scrolling to see. Tracked (like showRuler) purely so a later full
	 * re-render doesn't silently turn it back off; the actual scaling is computed client-side,
	 * since it depends on live viewport/content pixel sizes. */
	private fitToScreen = false;
	/** Manual zoom (5–200%, multiples of 5) — the alternative to "Fit to Screen" when fitting leaves the page too
	 * small. The two are mutually exclusive: moving the slider turns Fit off, and turning Fit on
	 * turns zoom off. zoomPercent is remembered even while zoomActive is false, so the slider
	 * keeps its last value. Tracked host-side purely so a full re-render doesn't reset it. */
	private zoomActive = false;
	private zoomPercent = 100;
	/** "Indicators" toggle — a panel-wide preference like showRuler, persisting across switching
	 * which record is previewed. */
	private indicatorsEnabled = false;
	/** Which indicator numbers are currently simulated "on". Reset (not persisted) whenever the
	 * set of relevant records changes — switching which record is previewed, or editing the
	 * "Compose sequence" list — since the available/meaningful numbers differ per record; survives
	 * a same-record re-render (e.g. a source edit). */
	private activeIndicators: Set<number> = new Set();
	/** Bumped whenever the preview moves to a different record on its own (tree click, source
	 * navigation) — the webview only restores its saved scroll position while this is unchanged, so
	 * a new record starts at the top. Deliberately *not* bumped by swapping with the overlay: that
	 * keeps you where you were on the page. */
	private scrollEpoch = 0;
	private disposables: vscode.Disposable[] = [];
	/** Set once the page says it's ready (see 'ready' in onDidReceiveMessage): a render sent
	 * before that would be lost. */
	private webviewReady = false;

	public static createOrShow(recordName: string, elements: PrtfElement[]): void {
		if (RecordPreviewPanel.current) {
			if (RecordPreviewPanel.current.recordName !== recordName) {
				RecordPreviewPanel.current.activeIndicators = new Set();
				// The overlay picker's own options already exclude whichever record is active
				// (see getHtml's overlayOptions), but the *stored* selection itself was never
				// actually cleared on a record switch, despite the intent — a stale overlay target
				// (from whatever record was active before) silently kept applying to the new one.
				RecordPreviewPanel.current.overlayRecordName = undefined;
				RecordPreviewPanel.current.scrollEpoch++;
			};
			RecordPreviewPanel.current.recordName = recordName;
			RecordPreviewPanel.current.elements = elements;
			RecordPreviewPanel.current.panel.reveal(vscode.ViewColumn.Beside);
			RecordPreviewPanel.current.render();
			return;
		};

		const panel = vscode.window.createWebviewPanel(
			'prtfRecordPreview',
			'PRTF Preview',
			vscode.ViewColumn.Beside,
			{
				enableScripts: true,
				retainContextWhenHidden: true,
				localResourceRoots: [vscode.Uri.joinPath(ExtensionState.context.extensionUri, 'media')]
			}
		);

		RecordPreviewPanel.current = new RecordPreviewPanel(panel, recordName, elements);
	};

	/**
	 * Whether the open preview panel currently has its "focus mode" on (source editor's group
	 * maximized away). revealInSourceEditor uses this to avoid undoing the maximize just to move
	 * the cursor.
	 */
	public static isFocusModeActive(): boolean {
		return RecordPreviewPanel.current?.focusModeActive ?? false;
	};

	/**
	 * Moves the source editor's cursor/selection to `lineIndex` and reveals it — shared by the
	 * tree view's click-to-navigate (via prtf-edit.navigation.ts's revealLine) and the preview
	 * panel's own click-to-navigate, so both land in the editor the same way. When focus mode is
	 * on, this deliberately skips `vscode.window.showTextDocument` (which would surface the source
	 * editor's hidden group and undo the maximize) and updates the tracked editor object directly
	 * instead, so the source is at the right spot whenever focus mode gets turned off. Otherwise
	 * behaves as a normal "reveal without stealing focus" jump.
	 * @param lineIndex - Zero-based line index to navigate to
	 */
	public static async revealInSourceEditor(lineIndex: number): Promise<void> {
		const document = ExtensionState.lastPrtfDocument;
		if (!document) {return;}

		const line = Math.max(0, Math.min(lineIndex, document.lineCount - 1));
		const position = new vscode.Position(line, 0);

		if (RecordPreviewPanel.isFocusModeActive() && ExtensionState.lastPrtfEditor) {
			const editor = ExtensionState.lastPrtfEditor;
			editor.selection = new vscode.Selection(position, position);
			editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
			return;
		};

		// Reuse whichever view column the source is already visible in, rather than letting
		// showTextDocument guess from "the active column" — with focus on a webview (the preview
		// panel, the tree view), that guess can resolve to the webview's own column and open a
		// second, unwanted copy of the source there instead of reusing the existing one.
		const visibleEditor = vscode.window.visibleTextEditors.find(e => e.document === document);
		const viewColumn = visibleEditor?.viewColumn ?? vscode.ViewColumn.One;

		const editor = await vscode.window.showTextDocument(document, { viewColumn, preserveFocus: true, preview: false });
		editor.selection = new vscode.Selection(position, position);
		editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
	};

	/** Re-renders the currently open preview with freshly parsed elements (e.g. after a source
	 * edit), if a panel is open — a no-op otherwise. */
	public static refreshIfOpen(elements: PrtfElement[]): void {
		if (!RecordPreviewPanel.current) {return;}
		RecordPreviewPanel.current.elements = elements;
		RecordPreviewPanel.current.render();
	};

	/**
	 * Points the preview (when open) at whatever's on `lineIndex` — called when a tree node is
	 * selected, *not* on every source cursor move (the preview deliberately doesn't follow the
	 * cursor around as you edit/scroll — only an explicit tree click or a click inside the preview
	 * itself changes what it shows). Switches the previewed
	 * record (re-rendering) when `lineIndex` lands in a different one than what's currently shown,
	 * or just moves the highlight (no re-render — avoids flicker/losing scroll position) when it's
	 * still within the currently shown record.
	 */
	public static syncToLine(elements: PrtfElement[], lineIndex: number): void {
		const panel = RecordPreviewPanel.current;
		if (!panel) {return;}

		const target = findElementAtLine(elements, lineIndex);
		if (!target) {return;}

		if (target.recordName !== panel.recordName) {
			panel.recordName = target.recordName;
			panel.elements = elements;
			panel.highlightLineIndex = target.targetLineIndex;
			panel.activeIndicators = new Set();
			panel.overlayRecordName = undefined;
			panel.scrollEpoch++;
			panel.render();
		} else {
			panel.postHighlight(target.targetLineIndex);
		};
	};

	private constructor(panel: vscode.WebviewPanel, recordName: string, elements: PrtfElement[]) {
		this.panel = panel;
		this.recordName = recordName;
		this.elements = elements;

		this.loadPageSetup(true);

		this.panel.webview.onDidReceiveMessage(message => this.onDidReceiveMessage(message), null, this.disposables);
		this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

		this.panel.webview.html = this.getHtml();
		this.render();
	};

	private async onDidReceiveMessage(message: any): Promise<void> {
		switch (message.type) {
			case 'ready':
				// The page has loaded media/preview.js: from now on every change reaches it
				this.webviewReady = true;
				this.render();
				break;
			case 'toggleFocusMode':
				await this.toggleFocusMode();
				break;
			case 'resolveAllReferencedFields':
				await vscode.commands.executeCommand('prtf-edit.resolve-all-referenced-fields');
				break;
			case 'toggleRuler':
				this.showRuler = !this.showRuler;
				this.panel.webview.postMessage({ type: 'rulerChanged', active: this.showRuler });
				break;
			case 'toggleFitToScreen':
				this.fitToScreen = !this.fitToScreen;
				if (this.fitToScreen) {
					this.zoomActive = false;
				};
				this.panel.webview.postMessage({ type: 'fitToScreenChanged', active: this.fitToScreen, zoomActive: this.zoomActive, zoomPercent: this.zoomPercent });
				break;
			case 'setZoom':
				// No echo back: the webview already applied it locally (and turned Fit off itself).
				this.zoomPercent = clampZoomPercent(message.percent, this.zoomPercent);
				this.zoomActive = true;
				this.fitToScreen = false;
				break;
			case 'openConfiguration':
				// Guards the same rule the button's own disabled state already enforces: opening
				// the Configuration panel "beside" this one would silently drop focus mode instead
				// of respecting it.
				if (!this.focusModeActive) {
					await vscode.commands.executeCommand('prtf-edit.configure-preview');
				};
				break;
			case 'openPageSetup':
				await this.showPageSetupMenu();
				break;
			case 'openProgramValues':
				await this.showProgramValuesMenu();
				break;
			case 'setSequence':
				this.sequence = Array.isArray(message.items)
					? message.items
						.filter((it: any) => typeof it?.recordName === 'string' && it.recordName)
						.map((it: any) => ({
							recordName: it.recordName,
							repeat: Math.max(1, Math.floor(Number(it.repeat)) || 1),
							repeatOnPageBreak: Boolean(it.repeatOnPageBreak)
						}))
					: [];
				// The composed sequence's own records determine which indicator numbers are even
				// meaningful — same reasoning as resetting on a plain record switch.
				this.activeIndicators = new Set();
				this.render();
				break;
			case 'setOverlay':
				this.overlayRecordName = typeof message.recordName === 'string' && message.recordName ? message.recordName : undefined;
				this.render();
				break;
			case 'swapOverlay': {
				// Double-click on the dimmed overlay record: jump to it, with the record just left
				// becoming the overlay — so the two can be edited back and forth against each other.
				if (this.sequence.length === 0 && this.overlayRecordName) {
					const target = this.elements.find((el): el is PrtfRecord => el.kind === 'record' && el.name === this.overlayRecordName);
					if (target) {
						this.overlayRecordName = this.recordName;
						this.recordName = target.name;
						this.activeIndicators = new Set();
						this.highlightLineIndex = undefined;
						this.render();
						await RecordPreviewPanel.revealInSourceEditor(target.lineIndex);
						// Only the record jumped to stays open in the tree, not every record visited
						// back and forth
						const treeView = ExtensionState.treeView as vscode.TreeView<unknown> | undefined;
						if (treeView?.visible) {
							await (ExtensionState.treeProvider as PrtfTreeProvider | undefined)?.collapseToRecords();
						};
						revealInTree(target.name, target.lineIndex);
					};
				};
				break;
			};
			case 'setOverlayRepeat':
				this.overlayRepeat = Boolean(message.enabled);
				this.render();
				break;
			case 'setIndicatorsEnabled':
				this.indicatorsEnabled = Boolean(message.enabled);
				this.render();
				break;
			case 'toggleIndicator':
				if (typeof message.number === 'number') {
					if (this.activeIndicators.has(message.number)) {
						this.activeIndicators.delete(message.number);
					} else {
						this.activeIndicators.add(message.number);
					};
					this.render();
				};
				break;
			case 'gotoLine':
				if (typeof message.lineIndex === 'number') {
					await RecordPreviewPanel.revealInSourceEditor(message.lineIndex);
					const target = findElementAtLine(this.elements, message.lineIndex);
					revealInTree(target?.recordName ?? this.recordName, message.lineIndex);
					// Drives the preview's own selection square directly, rather than relying on
					// the source cursor move above to loop back through a selection-change
					// listener — the preview no longer follows the cursor at all (only an explicit
					// tree click or a click inside the preview itself changes what's selected).
					this.postHighlight(target?.targetLineIndex ?? message.lineIndex);
				};
				break;
			case 'deselect':
				// Clicking blank space on the page (not on any field/constant) clears the selection —
				// the client already removed the highlight class itself; this just
				// keeps the server's own idea of the selection (used by the Actions menu, and
				// preserved across re-renders) in sync with it.
				this.highlightLineIndex = undefined;
				break;
			case 'moveItem':
				if (this.sequence.length === 0 && typeof message.lineIndex === 'number' && typeof message.newRow === 'number' && typeof message.newCol === 'number') {
					// Gate flow-mode baseline math by the same live indicator-simulation state the
					// page is currently rendered with (see resolveFlowModeMove's own doc comment) —
					// otherwise a preceding item's indicator-conditioned SPACEB/SPACEA/SKIPB/SKIPA
					// would silently disagree with the row the user is actually dragging within.
					const liveIndicators = this.indicatorsEnabled ? this.activeIndicators : new Set<number>();
					const isAttributeActive = (attr: PrtfAttribute) => isItemDisplayed(attr.indicators, liveIndicators);
					// The row the drag landed on is a page-absolute row (see cellFromEvent in the
					// webview script); an overlay declared earlier in the source can push the active
					// record's own flow-mode rows down the page by a fixed offset (see
					// resolveOverlayRowOffset). moveElement/resolveFlowModeMove know nothing about
					// that — they simulate the record's own flow in isolation from row 0 — so that
					// offset has to come back out here before the row reaches them.
					// That offset isn't always the whole overlay height: a SKIPB (an absolute jump)
					// earlier in the record — its own or one on an item above the dragged one — makes
					// everything after it land on the same row with or without the overlay. So
					// where possible it's measured directly, as the gap between the row this item is
					// drawn on right now and the row it has when simulated in isolation; the
					// overlay-height estimate is only the fallback.
					let rowOffset = 0;
					if (message.flow) {
						const rendered = this.collectCurrentItems().find(it => it.lineIndex === message.lineIndex && !it.overlay);
						const isolated = resolveFlowModeMove(this.elements, this.recordName, message.lineIndex, isAttributeActive);
						rowOffset = rendered && isolated.isFlowMode && isolated.currentRow !== undefined
							? rendered.row - isolated.currentRow
							: resolveOverlayRowOffset(this.elements, this.recordName, this.overlayRecordName);
					};
					moveElement(message.lineIndex, message.newRow - rowOffset, message.newCol, this.rows, this.cols, Boolean(message.flow), isAttributeActive);
				};
				break;
			case 'editSpacing':
				if (this.sequence.length === 0) {
					// The selected item's keyword buttons send its lineIndex (and which keyword);
					// without one, whatever's currently selected.
					const spacingLineIndex = typeof message.lineIndex === 'number' ? message.lineIndex : this.highlightLineIndex;
					if (typeof spacingLineIndex === 'number') {
						editSpacing(spacingLineIndex, typeof message.keyword === 'string' ? message.keyword : undefined);
					};
				};
				break;
			case 'editRecordSpacing':
				if (this.sequence.length === 0) {
					const record = this.elements.find((el): el is PrtfRecord => el.kind === 'record' && el.name === this.recordName);
					if (record) {await editRecordSpacing(record, typeof message.keyword === 'string' ? message.keyword : undefined);};
				};
				break;
			case 'editRecordAttributes':
				if (this.sequence.length === 0) {
					const record = this.elements.find((el): el is PrtfRecord => el.kind === 'record' && el.name === this.recordName);
					if (record) {await editRecordAttributes(record, typeof message.kind === 'string' ? message.kind : undefined);};
				};
				break;
			case 'editFileSpacing':
				if (this.sequence.length === 0) {
					const file = this.elements.find((el): el is PrtfFile => el.kind === 'file');
					if (file) {await editFileSpacing(file, typeof message.keyword === 'string' ? message.keyword : undefined);};
				};
				break;
			case 'actionsMenu':
				await this.showActionsMenu(typeof message.lineIndex === 'number' ? message.lineIndex : undefined);
				break;
			case 'editAttributes':
				if (this.sequence.length === 0) {
					// Same convention as editSpacing: the row's own buttons send the item's lineIndex
					// (and which keyword); without one, whatever's currently selected.
					const attrLineIndex = typeof message.lineIndex === 'number' ? message.lineIndex : this.highlightLineIndex;
					if (attrLineIndex !== undefined) {
						await editAttributes(attrLineIndex, typeof message.kind === 'string' ? message.kind : undefined);
					};
				};
				break;
			case 'addConstantAt':
				if (this.sequence.length === 0 && typeof message.row === 'number' && typeof message.col === 'number') {
					addConstantAt(this.recordName, message.row, message.col, this.rows, this.cols);
				};
				break;
			case 'addFieldAt':
				if (this.sequence.length === 0 && typeof message.row === 'number' && typeof message.col === 'number') {
					addFieldAt(this.recordName, message.row, message.col, this.rows, this.cols);
				};
				break;
		};
	};

	/**
	 * Toggles "focus mode": maximizes the preview's editor
	 * group so it fills the editing area, hiding the DDS source editor beside it. The Side Bar
	 * (Definition tree) isn't part of the editor grid, so it stays visible throughout. Uses VS
	 * Code's own maximize-group state rather than tracking layout ourselves — this only reflects
	 * toggles made through this button, and only updates the button label, not a full re-render
	 * (the grid itself doesn't change), so a manual un-maximize elsewhere wouldn't relabel it.
	 */
	private async toggleFocusMode(): Promise<void> {
		this.panel.reveal(undefined, false);
		await vscode.commands.executeCommand('workbench.action.toggleMaximizeEditorGroup');
		this.focusModeActive = !this.focusModeActive;
		this.panel.webview.postMessage({ type: 'focusModeChanged', active: this.focusModeActive });
	};

	/** The page items for whatever's currently configured (record/overlay/composed sequence,
	 * live indicator simulation) — shared between render() (the full HTML) and postHighlight()
	 * (just the selection status line, without paying for a full re-render on every click). */
	private collectCurrentItems(): PageItem[] {
		const composing = this.sequence.length > 0;
		const liveIndicators = this.indicatorsEnabled ? this.activeIndicators : new Set<number>();
		// positionRecordEntry lists the overlay's items first — buildPageGrid/buildOwnerGrid
		// resolve a shared cell to whichever item comes *last* in the array, so the active
		// record's own content (and its interactivity) always wins where the two overlap.
		return composing
			? collectComposedPageItems(this.elements, this.sequence, this.overflowLine, liveIndicators)
			: this.overlayRecordName
				? collectPageItemsWithOverlay(this.elements, this.recordName, this.overlayRecordName, liveIndicators, this.overlayRepeat, this.rows)
				: collectPageItems(this.elements, this.recordName, liveIndicators);
	};

	/** Updates the selection (highlightLineIndex) and tells the webview about it — both the plain
	 * highlight and the field/constant summary line above the toolbar buttons (see
	 * buildSelectionLabel) — without a full re-render, so a click/drag doesn't lose scroll
	 * position or flicker the page. Only valid to call when the previewed record/overlay/sequence
	 * haven't changed since the last render (an item's row/col here comes from that same
	 * configuration) — a change of record calls render() directly instead, which embeds the
	 * initial selection label itself. */
	/**
	 * The "⋮ Actions" menu (also on a right-click on the page): what can be done with the given
	 * field or constant, or, without one, with the record shown. The same commands as the tree's
	 * context menu. Nothing while composing a sequence, where nothing on the page is editable.
	 * @param lineIndex - Zero-based source line of the field/constant, if one is selected
	 */
	private async showActionsMenu(lineIndex: number | undefined): Promise<void> {
		if (this.sequence.length > 0) {return;};
		const element = lineIndex === undefined ? undefined
			: this.elements.find((el): el is PrtfField | PrtfConstant => (el.kind === 'field' || el.kind === 'constant') && el.lineIndex === lineIndex);
		if (element) {
			this.postHighlight(element.lineIndex);
			await this.showElementActions(element);
			return;
		};
		const record = this.elements.find((el): el is PrtfRecord => el.kind === 'record' && el.name === this.recordName);
		if (record) {
			await this.showRecordActions(record);
		};
	};

	/** The Actions menu for a field or constant. Each entry says what the element has set for it now. */
	private async showElementActions(element: PrtfField | PrtfConstant): Promise<void> {
		// The tree's commands take its node; they only read the element from it
		const node = { source: element };
		const isField = element.kind === 'field';
		const actions: ActionItem[] = [
			isField
				? { label: '$(edit) Edit Field...', description: describeFieldDefinition(element), run: () => editField(element.lineIndex) }
				: { label: '$(edit) Edit Text...', description: stripQuotes(element.name), run: () => editConstantText(element) },
			{ label: '$(symbol-color) Attributes...', description: describeAttributes(element.attributes, ITEM_ATTRIBUTE_KINDS), run: () => editAttributes(element.lineIndex) },
			{ label: '$(symbol-boolean) Indicators...', description: describeIndicators(element.indicators), run: () => vscode.commands.executeCommand('prtf-edit.edit-indicators', node) },
			// Placed with POSITION (AFPDS): where it prints is its POSITION; spacing keywords can't be
			// used with it
			currentPositionArgs(element) !== undefined
				? { label: '$(location) Position...', description: `POSITION(${currentPositionArgs(element)})`, run: () => editPosition(element.lineIndex, this.uom) }
				: { label: '$(fold) Spacing...', description: describeSpacing(element.attributes), run: () => editSpacing(element.lineIndex) },
			...(!isField ? [{ label: '$(whitespace) Fill to Width of...', run: () => vscode.commands.executeCommand('prtf-edit.fill-constant', node) }] : []),
			...(isField && element.reference === 'pending'
				? [{ label: '$(cloud-download) Resolve Referenced Field', run: () => vscode.commands.executeCommand('prtf-edit.resolve-referenced-field', node) }]
				: []),
			{ label: '$(copy) Copy...', run: () => vscode.commands.executeCommand('prtf-edit.copy-element', node) },
			{ label: '', kind: vscode.QuickPickItemKind.Separator },
			{ label: '$(trash) Delete', run: async () => {
				await deleteElement(element.lineIndex);
				this.highlightLineIndex = undefined;
			} }
		];
		// The same as the selection line above the page
		const item = this.collectCurrentItems().find(it => it.lineIndex === element.lineIndex && !it.overlay);
		const label = buildSelectionLabel(item) || (isField ? element.name : stripQuotes(element.name));
		await pickAndRun(actions, `${label} — Actions`);
	};

	/** The Actions menu for the record shown, when nothing on the page is selected. */
	private async showRecordActions(record: PrtfRecord): Promise<void> {
		const node = { source: record };
		const actions: ActionItem[] = [
			{ label: '$(symbol-color) Attributes...', description: describeAttributes(record.attributes, RECORD_ATTRIBUTE_KINDS), run: () => editRecordAttributes(record) },
			// Not in a record whose fields are placed with POSITION: spacing keywords can't be used there
			...(!this.elements.some(el => (el.kind === 'field' || el.kind === 'constant') && el.recordname === record.name && currentPositionArgs(el) !== undefined)
				? [{ label: '$(fold) Spacing...', description: describeSpacing(record.attributes), run: () => editRecordSpacing(record) }]
				: []),
			{ label: '$(primitive-square) Boxes and Lines...', description: describeShapes(recordShapes(record)), run: () => this.showShapesMenu(record.name) },
			...(programFieldsOfRecord(this.elements, record.name).length > 0 ? [{
				label: '$(symbol-variable) Program values...',
				description: describeProgramValues(valuesOfRecord(this.elements, record.name)),
				run: () => this.showProgramValuesMenu(record.name)
			}] : []),
			{ label: '$(edit) Rename...', run: async () => {
				await vscode.commands.executeCommand('prtf-edit.rename-record', node);
				// Keep showing it under its new name: it's still the record on that line
				this.showRecordAtLine(record.lineIndex);
			} },
			{ label: '$(copy) Copy...', run: () => vscode.commands.executeCommand('prtf-edit.copy-record', node) },
			{ label: '', kind: vscode.QuickPickItemKind.Separator },
			{ label: '$(trash) Delete', description: 'the record and everything in it', run: () => vscode.commands.executeCommand('prtf-edit.delete-record', node) }
		];
		await pickAndRun(actions, `Record ${record.name} — Actions`);
	};

	/** Shows the record on the given source line, e.g. after it was renamed. */
	private showRecordAtLine(lineIndex: number): void {
		this.elements = ExtensionState.lastPrtfElements;
		const record = this.elements.find((el): el is PrtfRecord => el.kind === 'record' && el.lineIndex === lineIndex);
		if (record && record.name !== this.recordName) {
			this.recordName = record.name;
			this.render();
		};
	};

	private postHighlight(lineIndex: number | undefined): void {
		this.highlightLineIndex = lineIndex;
		const item = lineIndex === undefined ? undefined : this.collectCurrentItems().find(it => it.lineIndex === lineIndex && !it.overlay);
		this.panel.webview.postMessage({ type: 'highlightLine', lineIndex: lineIndex ?? null, label: buildSelectionLabel(item) });
	};

	/** Sends the page what it shows now (see buildRenderMessage). Until the page has said it's
	 * ready, there's no one to send it to: it asks for its first render itself. */
	/** Saves a page setup for the source being previewed, applies it and redraws the page. */
	private async storePageSetup(setup: PageSetup): Promise<void> {
		this.applyPageSetup(normalizePageSetup(setup, this.pageSetup));
		const source = ExtensionState.lastPrtfDocument?.uri;
		if (source) {
			await savePageSetup(source, this.pageSetup);
			this.pageSetupSaved = true;
		};
		this.render();
	};

	/**
	 * The "Page setup" menu: one entry per value, showing what it is now; choosing one asks for
	 * its new value, saves it for this source and comes back to the menu, until it's closed.
	 */
	private async showPageSetupMenu(): Promise<void> {
		type Entry = vscode.QuickPickItem & { id?: string };
		let lastId: string | undefined;
		for (;;) {
			const setup = this.pageSetup;
			const entries: Entry[] = [
				{ id: 'devtype', label: 'Device type', description: setup.devtype },
				{ id: 'rows', label: 'Page length', description: `${setup.rows} lines` },
				{ id: 'cols', label: 'Page width', description: `${setup.cols} positions` },
				{ id: 'overflow', label: 'Overflow line', description: String(setup.overflow) },
				{ id: 'lpi', label: 'Lines per inch', description: String(setup.lpi) },
				{ id: 'cpi', label: 'Characters per inch', description: String(setup.cpi) },
				{ id: 'uom', label: 'Unit of measure', description: `${setup.uom} (for BOX, LINE, POSITION...)` }
			];
			const source = ExtensionState.lastPrtfDocument?.uri;
			const printerFile = source ? printerFileOfSource(source) : undefined;
			const actions: Entry[] = [];
			if (printerFile && getIBMiConnection()) {
				actions.push({ id: 'read', label: 'Read from IBM i', description: `the printer file ${printerFile.name} already created, in ${printerFile.library ?? 'the library list'}${printerFile.library ? ' or the library list' : ''}` });
			};
			if (this.pageSetupSaved) {
				actions.push({ id: 'reset', label: 'Reset to default', description: 'forget what was saved for this source' });
			};
			if (actions.length > 0) {
				entries.push({ label: '', kind: vscode.QuickPickItemKind.Separator }, ...actions);
			};
			const choice = await pickEntry(entries, lastId, 'Page setup',
				this.pageSetupSaved
					? 'Saved for this source (in VS Code, not in the source)'
					: 'The default for this source: any change is saved for it (in VS Code, not in the source)');
			if (!choice?.id) {return;};
			lastId = choice.id;

			switch (choice.id) {
				case 'devtype': {
					const value = await pickValue(DEVICE_TYPES, setup.devtype, 'Device type (DEVTYPE)');
					if (value !== undefined) {await this.storePageSetup({ ...setup, devtype: value });};
					break;
				};
				case 'lpi': {
					const value = await pickValue(LPI_VALUES, setup.lpi, 'Lines per inch (LPI)');
					if (value !== undefined) {await this.storePageSetup({ ...setup, lpi: value });};
					break;
				};
				case 'cpi': {
					const value = await pickValue(CPI_VALUES, setup.cpi, 'Characters per inch (CPI)');
					if (value !== undefined) {await this.storePageSetup({ ...setup, cpi: value });};
					break;
				};
				case 'uom': {
					const value = await pickValue(UOM_VALUES, setup.uom, 'Unit of measure (UOM)');
					if (value !== undefined) {await this.storePageSetup({ ...setup, uom: value });};
					break;
				};
				case 'rows': {
					const value = await askNumber('Page length, in lines', setup.rows, MAX_PAGE_SIZE);
					// A shorter page brings the overflow line up with it
					if (value !== undefined) {await this.storePageSetup({ ...setup, rows: value, overflow: Math.min(setup.overflow, value) });};
					break;
				};
				case 'cols': {
					const value = await askNumber('Page width, in print positions', setup.cols, MAX_PAGE_SIZE);
					if (value !== undefined) {await this.storePageSetup({ ...setup, cols: value });};
					break;
				};
				case 'overflow': {
					const value = await askNumber('Overflow line', setup.overflow, setup.rows);
					if (value !== undefined) {await this.storePageSetup({ ...setup, overflow: value });};
					break;
				};
				case 'read': {
					if (!printerFile) {break;};
					try {
						const attributes = await vscode.window.withProgress(
							{ location: vscode.ProgressLocation.Notification, title: `Reading the printer file ${printerFile.name} from the IBM i...` },
							() => readPrinterFileAttributes(printerFile.name, printerFile.library)
						);
						if (!attributes) {
							vscode.window.showWarningMessage(`No printer file ${printerFile.name} found in ${printerFile.library ? printerFile.library + ' or ' : ''}the library list. The page setup hasn't changed.`);
							break;
						};
						await this.storePageSetup(pageSetupFromPrinterFile(attributes, setup));
						vscode.window.showInformationMessage(`Page setup read from ${attributes.library}/${printerFile.name}: ${describePageSetup(this.pageSetup)}.`);
					} catch (error) {
						vscode.window.showErrorMessage(`Couldn't read the printer file ${printerFile.name}: ${error instanceof Error ? error.message : String(error)}`);
					};
					break;
				};
				case 'reset': {
					if (source) {await forgetPageSetup(source);};
					this.applyPageSetup(this.defaultPageSetup());
					this.pageSetupSaved = false;
					this.render();
					lastId = undefined;
					break;
				};
			};
		};
	};

	/**
	 * The "Program values" menu: the program fields (&FIELD) the record takes a BOX, LINE or
	 * POSITION measure from, each with the value it's drawn with. Choosing one asks for the value
	 * the program would set, saved for the source by field name (in VS Code, not in the source),
	 * so every record using it gets it; until it's given one, an example is used.
	 */
	private async showProgramValuesMenu(recordName = this.recordName): Promise<void> {
		type Entry = vscode.QuickPickItem & { id?: string };
		const source = ExtensionState.lastPrtfDocument?.uri;
		if (!source) {return;};
		const unit = this.uom === '*CM' ? 'cm' : 'in';
		const max = this.uom === '*CM' ? 57.79 : 22.75;
		let lastId: string | undefined;
		for (;;) {
			const names = programFieldsOfRecord(this.elements, recordName);
			if (names.length === 0) {
				vscode.window.showInformationMessage(`Record ${recordName} takes no BOX, LINE or POSITION measure from a program field.`);
				return;
			};
			const { values, examples } = valuesOfRecord(this.elements, recordName);
			const entries: Entry[] = names.map(name => ({
				id: name,
				label: `&${name}`,
				description: `${values[name]} ${unit}${examples.includes(name) ? ' — example' : ''}`
			}));
			const savedHere = names.filter(name => !examples.includes(name));
			if (savedHere.length > 0) {
				entries.push({ label: '', kind: vscode.QuickPickItemKind.Separator },
					{ id: '*clear', label: 'Back to examples', description: `forget the values of ${savedHere.map(n => '&' + n).join(', ')}` });
			};
			const choice = await pickEntry(entries, lastId, `Program values — ${recordName}`,
				'The values the program sets when it runs, to place the record as it would print (saved for this source, in VS Code, not in the source)');
			if (!choice?.id) {return;};
			lastId = choice.id;

			const saved = getStoredProgramValues(source);
			if (choice.id === '*clear') {
				savedHere.forEach(name => delete saved[name]);
				lastId = undefined;
			} else {
				const name = choice.id;
				const text = await vscode.window.showInputBox({
					title: `&${name}`,
					value: examples.includes(name) ? '' : String(values[name]),
					placeHolder: `${values[name]} (example)`,
					prompt: `The value the program sets, in ${this.uom === '*CM' ? 'centimeters' : 'inches'} (${this.uom}), from 0 to ${max}. Saved for every record of this source that uses &${name}. Empty: back to an example.`,
					validateInput: value => {
						if (value.trim() === '') {return undefined;};
						const n = Number(value.trim().replace(',', '.'));
						return Number.isFinite(n) && n >= 0 && n <= max ? undefined : `A measure from 0 to ${max}`;
					}
				});
				if (text === undefined) {continue;};
				if (text.trim() === '') {
					delete saved[name];
				} else {
					saved[name] = Number(text.trim().replace(',', '.'));
				};
			};
			await saveProgramValues(source, saved);
			programValueState.saved = saved;
			this.render();
		};
	};

	/**
	 * The "Boxes and Lines" menu of a record: its BOX and LINE keywords, to change or delete, and
	 * entries to add one. Comes back to the list after each change, until it's closed.
	 */
	private async showShapesMenu(recordName: string): Promise<void> {
		type Entry = vscode.QuickPickItem & { id?: string };
		const document = ExtensionState.lastPrtfDocument;
		if (!document) {return;};
		let lastId: string | undefined;
		for (;;) {
			// Read from the source as it is now: the tree's own copy is updated a moment later
			const record = parseDocument(document.getText()).find((el): el is PrtfRecord => el.kind === 'record' && el.name === recordName);
			if (!record) {return;};
			const shapes = recordShapes(record);
			const entries: Entry[] = shapes.map((shape, i) => ({
				id: `shape:${i}`,
				label: `$(${shape.keyword === 'BOX' ? 'primitive-square' : 'dash'}) ${shape.text.replace(/\s+/g, ' ')}`,
				description: `line ${shape.attribute.lineIndex + 1}`
			}));
			if (entries.length > 0) {entries.push({ label: '', kind: vscode.QuickPickItemKind.Separator });};
			entries.push({ id: 'add:BOX', label: '$(add) Add Box...' }, { id: 'add:LINE', label: '$(add) Add Line...' });
			const choice = await pickEntry(entries, lastId, `Boxes and Lines — ${recordName}`,
				shapes.length > 0 ? 'Choose one to change or delete, or add one' : 'No boxes or lines yet: add one');
			if (!choice?.id) {return;};
			lastId = choice.id;

			if (choice.id.startsWith('add:')) {
				const keyword = choice.id.substring(4) as 'BOX' | 'LINE';
				if (!await confirmShapesInRecord(record, this.elements)) {continue;};
				const draft = await this.editShapeDraft(newShapeDraft(keyword, this.uom), true);
				if (draft) {await this.applyShapeChange(document, record, undefined, shapeKeywordText(draft));};
				lastId = undefined;
				continue;
			};

			const shape = shapes[Number(choice.id.substring(6))];
			const action = await pickEntry<Entry>([
				{ id: 'edit', label: '$(edit) Edit...' },
				{ id: 'goto', label: '$(go-to-file) Go to Source' },
				{ label: '', kind: vscode.QuickPickItemKind.Separator },
				{ id: 'delete', label: '$(trash) Delete' }
			], 'edit', shape.text.replace(/\s+/g, ' '), 'What to do with it');
			if (action?.id === 'edit') {
				const args = shape.text.substring(shape.keyword.length + 1, shape.text.length - 1);
				const draft = await this.editShapeDraft(shapeDraftOf(shape.keyword, args), false);
				if (draft) {await this.applyShapeChange(document, record, shape, shapeKeywordText(draft));};
			} else if (action?.id === 'delete') {
				await this.applyShapeChange(document, record, shape, undefined);
				lastId = undefined;
			} else if (action?.id === 'goto') {
				await RecordPreviewPanel.revealInSourceEditor(shape.attribute.lineIndex);
				return;
			};
		};
	};

	/** Writes a box or line change in the source (see writeShape), or says why it couldn't. */
	private async applyShapeChange(document: vscode.TextDocument, record: PrtfRecord, existing: RecordShape | undefined, newText: string | undefined): Promise<void> {
		if (existing && newText !== undefined && existing.text.replace(/\s+/g, ' ') === newText) {return;};
		const edit = new vscode.WorkspaceEdit();
		const problem = writeShape(document, edit, record, existing, newText);
		if (problem) {
			vscode.window.showErrorMessage(`PRTF: ${problem}.`);
			return;
		};
		if (!await vscode.workspace.applyEdit(edit)) {
			vscode.window.showErrorMessage('PRTF: could not apply the change — the document may be read-only.');
		};
	};

	/**
	 * A box's or line's values, one entry each with what it is now, like the page setup: choosing
	 * one asks for it; "Add"/"Save" ends with the keyword as it stands.
	 * @returns The values chosen, or undefined when closed without saving
	 */
	private async editShapeDraft(start: ShapeDraft, isNew: boolean): Promise<ShapeDraft | undefined> {
		type Entry = vscode.QuickPickItem & { id?: string };
		const draft: Record<string, string | undefined> & ShapeDraft = { ...start } as any;
		const unit = this.uom === '*CM' ? 'cm' : 'in';
		const measure = (value: string) => value.startsWith('&') ? `${value} (program field)` : `${value} ${unit}`;
		const measures: [string, string][] = draft.keyword === 'BOX'
			? [['top', 'Top — down to its top edge'], ['left', 'Left — across to its left edge'], ['bottom', 'Bottom — down to its bottom edge'], ['right', 'Right — across to its right edge']]
			: [['down', 'Down — to where it starts'], ['across', 'Across — to where it starts'], ['length', 'Length']];
		let lastId: string | undefined;
		for (;;) {
			const entries: Entry[] = measures.map(([id, label]) => ({ id, label, description: measure(draft[id] ?? '') }));
			if (draft.keyword === 'LINE') {
				entries.push({ id: 'direction', label: 'Direction', description: draft.direction === '*HRZ' ? '*HRZ — horizontal' : '*VRT — vertical' });
			};
			entries.push({ id: 'width', label: 'Line width', description: SPECIAL_LINE_WIDTHS.includes(draft.width.toUpperCase()) ? draft.width : measure(draft.width) });
			if (draft.keyword === 'LINE') {
				const defaultPad = draft.direction === '*HRZ' ? '*BOT' : '*RIGHT';
				entries.push({ id: 'pad', label: 'Width grows to', description: draft.pad ?? `${defaultPad} (default)` });
			};
			entries.push({ id: 'color', label: 'Color', description: draft.color ?? '(none: black)' });
			entries.push({ label: '', kind: vscode.QuickPickItemKind.Separator },
				{ id: 'save', label: isNew ? `$(check) Add ${draft.keyword}` : '$(check) Save', description: shapeKeywordText(draft) });
			const choice = await pickEntry(entries, lastId, `${isNew ? 'New' : 'Edit'} ${draft.keyword}`,
				`Choose a value to change, then ${isNew ? 'Add' : 'Save'} (measures in ${this.uom}, from the page's top left corner)`);
			if (!choice?.id) {return undefined;};
			lastId = choice.id;

			switch (choice.id) {
				case 'save':
					return draft;
				case 'direction': {
					const value = await pickValue(['*HRZ', '*VRT'], draft.direction as string, 'Direction');
					// The side the width grows to depends on the direction
					if (value && value !== draft.direction) {draft.direction = value as '*HRZ' | '*VRT'; draft.pad = undefined;};
					break;
				};
				case 'pad': {
					const sides = draft.direction === '*HRZ' ? ['*BOT', '*TOP'] : ['*RIGHT', '*LEFT'];
					const value = await pickValue(sides, draft.pad ?? sides[0], 'Which side of the line its width grows to');
					// The default is left out of the keyword
					if (value) {draft.pad = value === sides[0] ? undefined : value;};
					break;
				};
				case 'width': {
					const picked = await pickEntry<Entry>([
						...SPECIAL_LINE_WIDTHS.map(width => ({ id: width, label: width, description: width === draft.width.toUpperCase() ? 'current' : undefined })),
						{ id: 'measure', label: 'A measure...', description: SPECIAL_LINE_WIDTHS.includes(draft.width.toUpperCase()) ? undefined : `current: ${draft.width}` }
					], SPECIAL_LINE_WIDTHS.includes(draft.width.toUpperCase()) ? draft.width.toUpperCase() : 'measure', 'Line width', '*NARROW, *MEDIUM and *WIDE are the printer\'s own widths');
					if (picked?.id === 'measure') {
						const value = await this.askShapeMeasure('Line width', SPECIAL_LINE_WIDTHS.includes(draft.width.toUpperCase()) ? '' : draft.width);
						if (value !== undefined) {draft.width = value;};
					} else if (picked?.id) {
						draft.width = picked.id;
					};
					break;
				};
				case 'color': {
					const value = await pickShapeColor(draft.color);
					if (value !== null) {draft.color = value;};
					break;
				};
				default: {
					const label = measures.find(([id]) => id === choice.id)?.[1] ?? choice.id;
					const value = await this.askShapeMeasure(label, draft[choice.id] ?? '');
					if (value !== undefined) {(draft as any)[choice.id] = value;};
				};
			};
		};
	};

	/** Asks for one measure of a box or line: a number in the file's unit, or &FIELD. */
	private async askShapeMeasure(title: string, current: string): Promise<string | undefined> {
		const text = await vscode.window.showInputBox({
			title,
			value: current,
			prompt: `In ${this.uom === '*CM' ? 'centimeters' : 'inches'} (${this.uom}), from 0 to ${maxShapeMeasure(this.uom)}, or a program field (&FIELD) the program sets`,
			validateInput: value => {
				const parsed = parseMeasureToken(value, this.uom, maxShapeMeasure(this.uom));
				return typeof parsed === 'string' ? undefined : parsed.error;
			}
		});
		if (text === undefined) {return undefined;};
		const parsed = parseMeasureToken(text, this.uom, maxShapeMeasure(this.uom));
		return typeof parsed === 'string' ? parsed : undefined;
	};

	/**
	 * What a record draws over the page, outside its fields: its BOX and LINE, and a box where each
	 * image, page segment and overlay goes (AFPRSC, PAGSEG, OVERLAY). Measures from program fields
	 * take the record's program values.
	 * @param overlay - Drawn dimmed and inert, as the overlay record
	 * @returns The HTML, and the keywords it couldn't draw
	 */
	private recordLayer(record: PrtfRecord, indicators: Set<number>, overlay: boolean): { html: string; notDrawn: string[] } {
		const isActive = (attr: PrtfAttribute) => isItemDisplayed(attr.indicators, indicators);
		const { values } = valuesOfRecord(this.elements, record.name);
		const shapes = collectAfpdsShapes(record.attributes ?? [], isActive, this.uom, values);
		const resources = collectAfpdsResources(record.attributes ?? [], isActive, this.uom, values);
		return {
			html: renderAfpdsShapesHtml(shapes.shapes, this.lpi, this.cpi, overlay) + renderAfpdsResourcesHtml(resources.resources, this.lpi, this.cpi, this.uom, overlay),
			notDrawn: [...shapes.notDrawn, ...resources.notDrawn]
		};
	};

	/** The page setup in use. */
	private get pageSetup(): PageSetup {
		return { devtype: this.devtype, rows: this.rows, cols: this.cols, overflow: this.overflowLine, lpi: this.lpi, cpi: this.cpi, uom: this.uom };
	};

	private applyPageSetup(setup: PageSetup): void {
		this.devtype = setup.devtype;
		this.rows = setup.rows;
		this.cols = setup.cols;
		this.overflowLine = setup.overflow;
		this.lpi = setup.lpi;
		this.cpi = setup.cpi;
		this.uom = setup.uom;
		programValueState.uom = setup.uom;
		pageScaleState.lpi = setup.lpi;
		pageScaleState.cpi = setup.cpi;
	};

	/** The page setup of a source with none saved: its PAGESIZE, or the size that fits everything
	 * in it, with *SCS, 6 LPI and 10 CPI. */
	private defaultPageSetup(): PageSetup {
		const size = computeAutoPageSize(this.elements);
		return defaultPageSetup(size.rows, size.cols);
	};

	/**
	 * Applies the page setup of the source being previewed — the one saved for it, else the
	 * default — when that source isn't the one whose setup is applied already (or always, when
	 * forced). So each printer file opens on its own page.
	 */
	private loadPageSetup(force = false): void {
		const source = ExtensionState.lastPrtfDocument?.uri;
		const key = source ? pageSetupSourceKey(source) : undefined;
		if (!force && key === this.pageSetupKey) {return;};
		this.pageSetupKey = key;
		const stored = source ? getStoredPageSetup(source) : undefined;
		this.applyPageSetup(stored ?? this.defaultPageSetup());
		this.pageSetupSaved = Boolean(stored);
		programValueState.saved = source ? getStoredProgramValues(source) : {};
	};

	private render(): void {
		this.loadPageSetup();
		const records = this.elements.filter((e): e is PrtfRecord => e.kind === 'record');
		if (!records.some(r => r.name === this.recordName) && records.length > 0) {
			this.recordName = records[0].name;
		};

		const composing = this.sequence.length > 0;
		this.panel.title = composing ? 'Preview: (composed)' : `Preview: ${this.recordName || '(no records)'}`;
		if (!this.webviewReady) {return;};
		this.panel.webview.postMessage(this.buildRenderMessage(records, this.collectCurrentItems()));
	};

	/** Everything the page shows for the current state (record, overlay, sequence, indicators,
	 * selection, toolbar), as the 'render' message media/preview.js applies — see applyRender
	 * there. The page grid itself is built here, as HTML, and the script only puts it in place. */
	private buildRenderMessage(records: PrtfRecord[], items: PageItem[]): object {
		const composing = this.sequence.length > 0;
		const liveIndicators = this.indicatorsEnabled ? this.activeIndicators : new Set<number>();

		// The selected field/constant's own summary line (name/size/position, or "1 constant
		// selected"/width for a constant) — see buildSelectionLabel. Computed from `items` (this
		// same render's own list) so it always agrees with whatever the page just resolved this
		// item's row/col to, overlay offset and live indicator simulation included.
		const initialSelectedItem = items.find(it => it.lineIndex === this.highlightLineIndex && !it.overlay);
		const initialSelectionLabel = buildSelectionLabel(initialSelectedItem);

		// AFPDS-only keywords (BOX, PAGSEG, BARCODE, ...) the preview can't draw — see
		// findUnsupportedAfpdsKeywordsInRecord. Scoped to the single previewed record, same as the
		// spacing badges just below; a composed sequence can mix several records, so there's no one
		// record to point the warning at there.
		// BOX and LINE are drawn over the page (see renderAfpdsShapesHtml): they stay in that
		// warning only when one of them can't be (a value from a program field, say).
		const previewedRecord = records.find(r => r.name === this.recordName);
		// A measure from a program field (&FIELD) is drawn with the value given for it, else an
		// example: the toolbar says which are examples, to give them values
		const recordValues = previewedRecord ? valuesOfRecord(this.elements, previewedRecord.name) : { values: {}, examples: [] };
		const afpdsLayer = !composing && previewedRecord
			? this.recordLayer(previewedRecord, liveIndicators, false)
			: { html: '', notDrawn: [] };
		const unsupportedAfpdsKeywords = (!composing ? findUnsupportedAfpdsKeywordsInRecord(this.elements, this.recordName) : [])
			.filter(keyword => !LAYER_KEYWORDS.includes(keyword) || afpdsLayer.notDrawn.includes(keyword));
		const overlayRecord = !composing && this.overlayRecordName ? records.find(r => r.name === this.overlayRecordName) : undefined;
		const overlayLayerHtml = overlayRecord ? this.recordLayer(overlayRecord, new Set(), true).html : '';
		const afpdsShapesHtml = overlayLayerHtml + afpdsLayer.html;
		// Composing: each record's BOX, LINE, images, page segments and overlays on the page(s) it
		// prints on
		const composedShapesHtml = new Map<number, string>();
		if (composing) {
			for (const { record, page } of composedRecordPages(this.elements, this.sequence, this.overflowLine, liveIndicators)) {
				const { html } = this.recordLayer(record, liveIndicators, false);
				if (html) {composedShapesHtml.set(page, (composedShapesHtml.get(page) ?? '') + html);};
			};
		};
		// A field placed with a POSITION that isn't a measure can't be drawn: POSITION stays in
		// the warning then (any other is drawn, see renderPositionedItemsHtml)
		const unplacedPosition = previewedRecord !== undefined && this.elements.some(el =>
			(el.kind === 'field' || el.kind === 'constant') && el.recordname === previewedRecord.name
			&& findPosition(el.attributes ?? [], undefined, recordValues.values) === 'program');
		const afpdsWarningKeywords = unsupportedAfpdsKeywords.filter(keyword => keyword !== 'POSITION' || unplacedPosition);

		// Record- and file-level spacing badges (see field/constant's own corner spacing arrow) — shown
		// only outside composition, where "the current record"/"the file" are still single,
		// unambiguous things a click can act on (editRecordSpacing/editFileSpacing each take one
		// specific record/file, not a composed chain of them).
		const currentRecord = !composing ? records.find(r => r.name === this.recordName) : undefined;
		const recordSpacingEntries = currentRecord && getKeywordVisibility('record') ? readSpacingEntries(currentRecord.attributes, SPACING_KEYWORDS, liveIndicators) : [];
		const recordAttributeEntries = currentRecord && getKeywordVisibility('record') ? readAttributeEntries(currentRecord.attributes, RECORD_ATTRIBUTE_KINDS, liveIndicators) : [];
		const fileElement = !composing ? this.elements.find((el): el is PrtfFile => el.kind === 'file') : undefined;
		const fileSpacingEntries = fileElement && getKeywordVisibility('file') ? readSpacingEntries(fileElement.attributes, FILE_SPACING_KEYWORDS, liveIndicators) : [];
		// Each level shown in the configuration keeps its place even with no keywords (dimmed then),
		// so the page doesn't move when they come and go
		const showRecordKeywords = Boolean(currentRecord && getKeywordVisibility('record'));
		const showFileKeywords = Boolean(fileElement && getKeywordVisibility('file'));

		// "Indicators" toggle: which record(s) to scan for available indicator numbers — just the
		// one being previewed normally, or every record named in the composed sequence while
		// composing (several may be shown at once there).
		const indicatorRecordNames = this.sequence.length > 0
			? [...new Set(this.sequence.map(entry => entry.recordName).filter(Boolean))]
			: [this.recordName].filter(Boolean);
		const availableIndicatorNumbers = collectIndicatorNumbers(this.elements, indicatorRecordNames);
		const hasIndicators = availableIndicatorNumbers.length > 0;
		if (!hasIndicators && this.indicatorsEnabled) {
			// Nothing left to simulate (e.g. the last indicator-conditioned keyword in this record
			// was just dragged/edited away) — the "Indicators" control itself is about to stop being
			// rendered at all, so its state shouldn't linger checked for whenever one reappears.
			this.indicatorsEnabled = false;
			this.activeIndicators = new Set();
		};
		// Ruler ("📏 Ruler" toggle): a column-number header (every 5 columns) and a row-number
		// gutter, both outside `.page` itself (a sibling in the same CSS grid) so toggling them
		// never touches `.page`'s own markup/padding — and with it, never risks the drag/measure
		// column math that already had to be hard-won correct once (see measure() in media/preview.js).
		const rulerLineHtml = escapeHtml(buildColumnRuler(this.cols));
		const gutterDigits = String(this.rows).length;
		const gutterCellsHtml = Array.from({ length: this.rows }, (_, i) =>
			`<div class="pf-gutter-cell">${String(i + 1).padStart(gutterDigits, ' ')}</div>`
		).join('');

		// One or more stacked "sheets" — more than one only once composed content has actually
		// rolled past the overflow/page-length threshold (see collectComposedPageItems); outside
		// composition, items carry no `.page` at all, so this is always exactly one, unlabeled,
		// identical to the single-page rendering before pagination existed.
		const pageNumbers = [...new Set([...items.map(it => it.page ?? 1), ...composedShapesHtml.keys()])].sort((a, b) => a - b);
		const showPageLabels = pageNumbers.length > 1;
		// A printer that prints with fonts (AFPDS, IPDS) draws each item in its FONT; any other
		// (SCS, LINE...) in the page's font, as before
		const fontCpi = FONT_DEVICE_TYPES.includes(this.devtype) ? this.cpi : undefined;
		const pagesHtml = (pageNumbers.length ? pageNumbers : [1]).map(pageNum => {
			// Fields placed with POSITION aren't in the character grid: they're drawn over it,
			// with the BOX/LINE shapes (see renderPositionedItemsHtml)
			const pageItems = items.filter(it => (it.page ?? 1) === pageNum && !it.afpPosition);
			const positionedItems = items.filter(it => (it.page ?? 1) === pageNum && it.afpPosition);
			const gridLines = buildPageGrid(this.rows, this.cols, pageItems);
			const ownerGrid = buildOwnerGrid(this.rows, this.cols, pageItems);
			const stackGrid = buildStackGrid(this.rows, this.cols, pageItems);
			const rowsHtml = gridLines
				.map((line, i) => `<div class="pf-line">${renderLineHtml(line, ownerGrid[i], stackGrid[i], pageItems, fontCpi)}</div>`)
				.join('');
			const shapesHtml = composing ? composedShapesHtml.get(pageNum) ?? '' : pageNum === 1 ? afpdsShapesHtml : '';
			const layerHtml = shapesHtml + renderPositionedItemsHtml(positionedItems, this.lpi, this.cpi, this.uom);
			const layer = layerHtml ? `<div class="pf-afp-layer">${layerHtml}</div>` : '';
			const label = showPageLabels ? `<div class="pf-page-label">Page ${pageNum}</div>` : '';
			return `<div class="pf-page-group">${label}<div class="pf-page-grid">` +
				`<div class="pf-ruler-corner"></div>` +
				`<div class="pf-ruler-line">${rulerLineHtml}</div>` +
				`<div class="pf-gutter">${gutterCellsHtml}</div>` +
				`<div class="page">${rowsHtml}${layer}</div>` +
				`</div></div>`;
		}).join('');

		// The current record's own spacing badge — a sibling of #pageScaleBox (not nested inside
		// it, or its own "Fit to Screen" CSS transform would distort/break position: sticky below)
		// in .page-wrapper's own flex row, so it keeps its natural place to the left of the sheet
		// while staying pinned near the top of the visible area as the page scrolls underneath it
		// — rather than the page's own top-left corner scrolling away with the rest of the content
		// (see .pf-record-spacing-badge). Once per record, not per page, since a composed sequence
		// (where recordSpacingEntries is always empty — see its own computation above) is the only
		// case with more than one.
		// Written out in full (SKIPB(1), HIGHLIGHT, ...) rather than a lone "S", stacked vertically
		// with a rule between the spacing keywords and the other attributes when both exist.
		// The file's own spacing goes in a row above the page; the record's own spacing and other
		// attributes stack beside it, with a rule between the two groups when both exist.
		const fileRowHtml = showFileKeywords
			? `<div class="pf-file-spacing-row${fileSpacingEntries.length > 0 ? '' : ' pf-keywords-empty'}"><span class="pf-scope-label"${fileSpacingEntries.length > 0 ? '' : ' title="The file has no SKIPB/SKIPA"'}>File keywords</span>${fileSpacingEntries.map(e =>
				`<button type="button" class="spacing-item-btn${e.active ? ' active' : ''}" data-file-spacing="${e.keyword}" title="${escapeHtml(`File ${e.keyword}(${e.value})${e.active ? '' : ' — not active (indicator condition not met)'} — click to change`)}">${e.keyword}(${e.value})</button>`).join('')}</div>`
			: '';
		const gutterGroups = [
			recordSpacingEntries.map(e =>
				`<button type="button" class="spacing-item-btn${e.active ? ' active' : ''}" data-record-spacing="${e.keyword}" title="${escapeHtml(`Record ${e.keyword}(${e.value})${e.active ? '' : ' — not active (indicator condition not met)'} — click to change`)}">${e.keyword}(${e.value})</button>`),
			recordAttributeEntries.map(e =>
				`<button type="button" class="spacing-item-btn${e.active ? ' active' : ''}" data-record-attr="${e.kind}" title="${escapeHtml(`Record ${e.title}${e.active ? '' : ' — not active (indicator condition not met)'} — click to change`)}">${escapeHtml(e.label)}</button>`)
		].filter(group => group.length > 0);
		const recordButtonsHtml = gutterGroups.map(group => group.join('')).join('<hr class="pf-gutter-sep">');
		const recordBadgeHtml = showRecordKeywords
			? `<div class="pf-record-spacing-badge${recordButtonsHtml ? '' : ' pf-keywords-empty'}"><span class="pf-scope-label"${recordButtonsHtml ? '' : ' title="The record has no spacing or attribute keywords"'}>Record keywords</span>${recordButtonsHtml}</div>`
			: '';

		return {
			type: 'render',
			afpdsKeywords: afpdsWarningKeywords,
			// The record's program fields, each with the value it's drawn with and whether that's
			// an example (none given for it yet)
			programValues: !composing ? Object.entries(recordValues.values).map(([name, value]) => ({ name, value, example: recordValues.examples.includes(name) })) : [],
			// Referenced fields of the whole source still pending (a warning in the toolbar)
			pendingReferencedCount: getPendingReferencedFields(this.elements).length,
			rows: this.rows,
			cols: this.cols,
			overflowLine: this.overflowLine,
			pageSetup: this.pageSetup,
			pageSetupSaved: this.pageSetupSaved,
			rowHeightEm: rowHeightEm(this.lpi, this.cpi),
			focusModeActive: this.focusModeActive,
			showRuler: this.showRuler,
			fitToScreen: this.fitToScreen,
			zoomActive: this.zoomActive,
			zoomPercent: this.zoomPercent,
			markerAlwaysVisible: getSpacingMarkerAlwaysVisible(),
			showFieldKeywords: getKeywordVisibility('field'),
			// The "Compose sequence" rows' own selects, and the overlay picker — there's no
			// standalone "which record" selector in the toolbar itself; the previewed record
			// follows the source cursor / tree selection instead.
			recordNames: records.map(r => r.name),
			recordName: this.recordName,
			overlayRecordName: this.overlayRecordName ?? null,
			overlayRepeat: this.overlayRepeat,
			overlayStartRow: overlayStartRow(items, this.overlayRecordName) ?? null,
			// "Indicators" is only offered once the record (or the composed sequence) has some
			indicatorNumbers: availableIndicatorNumbers,
			indicatorsEnabled: this.indicatorsEnabled,
			activeIndicators: [...this.activeIndicators],
			sequence: this.sequence,
			highlightLineIndex: this.highlightLineIndex ?? null,
			selectionLabel: initialSelectionLabel,
			fileRowHtml,
			recordBadgeHtml,
			pagesHtml,
			// The page goes back to the top only when this changes (another record, or composing)
			scrollScope: `${this.scrollEpoch}${composing ? ' (composed)' : ''}`
		};
	};

	/** The page, set once when the panel opens: the toolbar and the places the 'render' messages
	 * fill in (see buildRenderMessage), with the styles and script from media/. */
	private getHtml(): string {
		const media = (name: string) =>
			this.panel.webview.asWebviewUri(vscode.Uri.joinPath(ExtensionState.context.extensionUri, 'media', name));
		return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<link rel="stylesheet" href="${media('preview.css')}">
</head>
<body>
	<div id="toolbarContainer">
		<div id="afpdsWarning" style="display:none" title="Not drawn by this preview — check the source for what these actually produce"></div>
		<div id="toolbarRow1" class="toolbar-row">
			<span id="info"></span>
			<button id="pendingRefsBtn" style="display:none"></button>
			<button id="programValuesBtn" style="display:none"></button>
			<button id="focusModeBtn" title="Hide the source code editor to focus on the preview (tree view stays visible)">🗖 Focus</button>
			<button id="configBtn" title="Configure the preview (decimal format, date separator)">⚙ Configuration</button>
		</div>
		<div id="toolbarRow2" class="toolbar-row">
			<button id="pageSetupBtn" title="The page this printer file prints on (device type, size, overflow line, LPI, CPI) — kept for this source in VS Code, not in the source">📄 Page setup...</button>
			<span id="pageSetupSummary"></span>
			<label id="overlayLabel" title="Show another record dimmed behind this one, as a read-only reference — e.g. to check a detail row doesn't collide with the header above it">Overlay:
				<select id="overlaySelect"></select>
				<label title="Keep tiling read-only copies of the overlay further down the page, so a reference copy stays visible even after SKIPB/SPACEB has pushed this record's own content far down">
					<input type="checkbox" id="overlayRepeatToggle" disabled> 🔁 Repeat
				</label>
			</label>
			<label title="Print several records one after another, as the program would, with page breaks at the overflow line"><input type="checkbox" id="composeToggle"> Compose sequence</label>
		</div>
		<div id="toolbarRow3" class="toolbar-row">
			<button id="addFieldBtn" title="Click, then click a point on the page to place a new field there">+ Field</button>
			<button id="addConstantBtn" title="Click, then click a point on the page to place a new constant there">+ Constant</button>
			<button id="rulerBtn" title="Show row numbers and a column ruler (every 5 columns) alongside the page">📏 Ruler</button>
			<button id="fitScreenBtn" title="Scale the whole page to fit the visible area, so nothing is hidden below the fold">🔍 Fit to Screen</button>
			<label title="Zoom the page (5%–200%, in steps of 5). Turns Fit to Screen off.">🔎 Zoom<input id="zoomInput" type="number" min="5" max="200" step="5" value="100">%</label>
			<button id="actionsBtn" title="What can be done with the selected field or constant (edit, attributes, indicators, spacing, copy, delete...) or, with nothing selected, with the record. Right-clicking the page opens it too">⋮ Actions</button>
		</div>
		<div id="toolbarRow4" class="toolbar-row">
			<label id="indicatorsLabel" style="display:none" title="Simulate which indicators are on, to preview conditional fields/constants/keywords — including a conditioned SKIPB/SPACEB/SPACEA/SKIPA, which shifts everything printed after it">
				<input type="checkbox" id="indicatorsToggle"> Indicators
			</label>
			<span id="selectionLabel"></span>
		</div>
		<div id="toolbarRow5" class="toolbar-row" style="display:none">
			<span id="indicatorList"></span>
		</div>
		<div id="toolbarRowSpacing" class="toolbar-row" style="display:none">
			<span id="spacingList"></span>
		</div>
		<div id="sequenceBar" class="toolbar-row">
			<span id="sequenceRows"></span>
			<button id="addSequenceRowBtn" title="Add another record format to the composed sequence">+ Row</button>
		</div>
	</div>
	<div class="page-wrapper">
		<div class="pf-page-flex-row">
			<div id="fileRow" style="display:contents"></div>
			<div id="recordGutter" class="pf-record-spacing-gutter" style="display:none"></div>
			<div id="pageScaleBox">
				<div id="page"></div>
			</div>
		</div>
	</div>
	<script src="${media('preview.js')}"></script>
</body>
</html>`;
	};

	private dispose(): void {
		RecordPreviewPanel.current = undefined;
		this.panel.dispose();
		while (this.disposables.length) {
			const d = this.disposables.pop();
			if (d) {d.dispose();}
		};
	};
};

/** A field's definition as the Actions menu shows it, e.g. "S (11,2)" or "A (30)". */
function describeFieldDefinition(field: PrtfField): string {
	if (field.reference === 'pending' && !field.length) {
		return 'referenced, not resolved';
	};
	const size = field.decimals ? `${field.length},${field.decimals}` : `${field.length ?? 0}`;
	return `${(field.type ?? '').trim() || 'A'} (${size})`;
};

/** The appearance keywords set on an element or record, as written, e.g. "COLOR(RED) UNDERLINE";
 * empty when there's none. */
function describeAttributes(attributes: PrtfAttribute[] | undefined, kinds: readonly string[]): string {
	return readAttributeEntries(attributes, kinds, new Set()).map(entry => entry.title).join('  ');
};

/** The spacing keywords set, e.g. "SPACEB(1) SPACEA(2)"; empty when there's none. */
function describeSpacing(attributes: PrtfAttribute[] | undefined): string {
	return readSpacingEntries(attributes, SPACING_KEYWORDS, new Set()).map(entry => `${entry.keyword}(${entry.value})`).join('  ');
};

/** The condition an element prints on, e.g. "50 AND NOT 61"; empty when it always prints. */
function describeIndicators(indicators: PrtfIndicator[] | undefined): string {
	return groupIndicatorsByCondition(indicators)
		.map(group => group.map(ind => `${ind.active ? '' : 'NOT '}${ind.number}`).join(' AND '))
		.join('  OR  ');
};

/** One entry of the Actions menu: what it says and what it does (a separator does nothing). */
type ActionItem = vscode.QuickPickItem & { run?: () => unknown };

/**
 * The height of a line of the page, in em of its font, for the page to have the paper's
 * proportions: a line is 1/LPI inch high and a character 1/CPI wide, and Courier New's characters
 * are 0.6em wide — so 0.6 x CPI / LPI (1 at 6 LPI and 10 CPI). Never under 0.75em, so lines of text
 * don't run into each other at a high LPI (the page is a little taller than the paper then).
 */
export function rowHeightEm(lpi: number, cpi: number): number {
	return Math.max(0.75, +(0.6 * cpi / lpi).toFixed(4));
};

/**
 * BOX and LINE drawn over the page, in a layer the size of its character grid: a measure in
 * inches is so many lines down (at the file's LPI) and so many characters across (at its CPI), in
 * the grid's own units (--pf-row, --pf-col), so the shapes keep their place at any zoom. A line
 * width is never less than a pixel, so it's always seen.
 */
function renderAfpdsShapesHtml(shapes: AfpdsShape[], lpi: number, cpi: number, overlay = false): string {
	const along = (inches: number, perInch: number, unit: string) => `calc(${+(inches * perInch).toFixed(4)} * var(${unit}))`;
	const size = (value: number | ShapeWidth, perInch: number, unit: string): string => {
		if (typeof value === 'number') {return `max(1px, ${along(value, perInch, unit)})`;};
		return 'px' in value ? `${value.px}px` : `max(1px, ${along(value.inches, perInch, unit)})`;
	};
	const fromEnd = (value: number | ShapeWidth) => typeof value !== 'number' && Boolean(value.fromEnd);
	const rectStyle = (rect: ShapeRect): string => {
		const height = size(rect.height, lpi, '--pf-row');
		const width = size(rect.width, cpi, '--pf-col');
		const top = along(rect.top, lpi, '--pf-row');
		const left = along(rect.left, cpi, '--pf-col');
		return `top:${fromEnd(rect.height) ? `calc(${top} - ${height})` : top};` +
			`left:${fromEnd(rect.width) ? `calc(${left} - ${width})` : left};` +
			`height:${height};width:${width}`;
	};
	// An overlay record's shapes are dimmed and inert, like its fields (see PageItem.overlay)
	return shapes.map(shape => shape.rects.map(rect =>
		`<div class="pf-afp-shape${overlay ? ' pf-overlay' : ''}"` +
		(overlay ? '' : ` data-shape-line="${shape.lineIndex}" title="${escapeHtml(shape.text)}"`) +
		` style="${rectStyle(rect)}${shape.color ? `;background:${shape.color}` : ''}"></div>`
	).join('')).join('');
};

/** The record keywords drawn over the page (see recordLayer). */
const LAYER_KEYWORDS: string[] = ['BOX', 'LINE', 'AFPRSC', 'PAGSEG', 'OVERLAY', 'BARCODE'];

/**
 * A box where each image, page segment or overlay goes: at its place and size (in the grid's own
 * units, like the shapes), with what it is. One whose size isn't in the source is drawn at a
 * standard size, dotted, and says so.
 */
function renderAfpdsResourcesHtml(resources: AfpdsResource[], lpi: number, cpi: number, uom: string, overlay = false): string {
	const along = (inches: number, perInch: number, unit: string) => `calc(${+(inches * perInch).toFixed(4)} * var(${unit}))`;
	const unit = uom === '*CM' ? 'cm' : 'in';
	const inUnit = (inches: number) => +(uom === '*CM' ? inches * 2.54 : inches).toFixed(2);
	return resources.map(resource => {
		const icon = resource.keyword === 'OVERLAY' ? '🗂' : resource.keyword === 'PAGSEG' ? '🧩' : resource.type?.startsWith('*PDF') ? '📄' : '🖼';
		const what = resource.keyword === 'AFPRSC' ? `${resource.type ?? ''}`.trim() : resource.keyword;
		const size = resource.sizeKnown ? `${inUnit(resource.width)} × ${inUnit(resource.height)} ${unit}` : 'size unknown';
		const rotation = resource.rotation ? ` · ${resource.rotation}°` : '';
		const style = `top:${along(resource.top, lpi, '--pf-row')};left:${along(resource.left, cpi, '--pf-col')};` +
			`height:${along(resource.height, lpi, '--pf-row')};width:${along(resource.width, cpi, '--pf-col')}`;
		const title = [resource.text, resource.path ? `Path: ${resource.path}` : '', resource.sizeKnown ? '' : 'Its size is in the object or the file, not in the source: drawn at a standard size']
			.filter(Boolean).join('\n');
		return `<div class="pf-afp-resource${resource.sizeKnown ? '' : ' pf-size-unknown'}${overlay ? ' pf-overlay' : ''}"` +
			(overlay ? '' : ` data-shape-line="${resource.lineIndex}"`) + ` title="${escapeHtml(title)}" style="${style}">` +
			`<span class="pf-afp-resource-label"><span>${icon} ${escapeHtml(what)}</span>` +
			`<span class="pf-afp-resource-name">${escapeHtml(resource.name)}</span>` +
			`<span>${escapeHtml(size + rotation)}</span></span></div>`;
	}).join('');
};

/**
 * Fields placed with POSITION, drawn over the page at their exact place: `down` lines down (at
 * the file's LPI) is where the text's baseline is, as AFP prints it — the span's top goes up from
 * there by the baseline's own place in a grid line (--pf-baseline); `across` characters across (at
 * its CPI) is where the text starts.
 * @param uom - The file's unit of measure, *INCH or *CM
 */
function renderPositionedItemsHtml(items: PageItem[], lpi: number, cpi: number, uom: string): string {
	const toInches = (value: number) => uom === '*CM' ? value / 2.54 : value;
	return items.map(item => {
		const position = item.afpPosition!;
		const down = +(toInches(position.down) * lpi).toFixed(4);
		const across = +(toInches(position.across) * cpi).toFixed(4);
		const place = `top:calc(${down} * var(--pf-row) - var(--pf-baseline));left:calc(${across} * var(--pf-col))`;
		return itemSpanHtml(item, fontTextHtml(item.text, item.afpFont, cpi, item.kind === 'field'), undefined, place);
	}).join('');
};

/**
 * A positioned item's text in its FONT: in its typeface when the preview knows it, and at its
 * point size when one is given. The page's font is 1/CPI of an inch per character, 0.6 of its
 * size, so a point (1/72 inch) is CPI × 0.6 / 72 of it: at 10 CPI, 12 points is the page's own
 * size. The text stays on the line's baseline, where POSITION puts it.
 */
function fontTextHtml(text: string, font: AfpdsFont | undefined, cpi: number, isField = false): string {
	// A field placed with POSITION has no columns to keep to: cut at its length in characters of
	// average width for its font (0.55 of its size), roughly what its longest data takes
	return fontSpanHtml(escapeHtml(text), font, cpi, '', isField ? text.length * 0.55 : undefined) ?? escapeHtml(text);
};

/**
 * `contentHtml` in a <span> drawing it in `font` (see fontTextHtml); undefined when the font
 * changes nothing (an identifier the preview doesn't know, with no point size).
 * @param clipEm - For a field: how wide it's drawn at most, in its font's size. Its text is a
 *   placeholder ("OOOO"), far wider in a proportional font than the data it prints, so it's cut
 *   there and doesn't run over what follows it.
 */
function fontSpanHtml(contentHtml: string, font: AfpdsFont | undefined, cpi: number, extraClass = '', clipEm?: number): string | undefined {
	if (!font || (!font.typeface && !font.pointSize)) {return undefined;};
	// Its size as a share of the page's font: a point is CPI × 0.6 / 72 of it (see fontTextHtml)
	const scale = font.pointSize ? font.pointSize * cpi * 0.6 / 72 : 1;
	const styles = [
		font.pointSize ? `font-size:${+scale.toFixed(4)}em` : '',
		clipEm !== undefined ? `width:${+clipEm.toFixed(4)}em` : ''
	].filter(Boolean);
	const style = styles.length > 0 ? ` style="${styles.join(';')}"` : '';
	const typeface = font.typeface;
	const cssClass = ['pf-afp-font', extraClass, clipEm !== undefined ? 'pf-font-clip' : '', typeface ? `pf-font-${typeface.family}` : '', typeface?.bold ? 'pf-bold' : '', typeface?.italic ? 'pf-italic' : '']
		.filter(Boolean).join(' ');
	return `<span class="${cssClass}"${style}>${contentHtml}</span>`;
};

/**
 * An item's text in the grid, in its FONT: drawn from its first column on the line's baseline,
 * over its own columns, kept by the same text in the page's font, hidden. So it takes the place
 * the grid gives it (selection, dragging, what follows it on the line), and a font larger than
 * the line doesn't make the line taller: lines are as far apart as the LPI puts them.
 */
function gridFontHtml(segmentHtml: string, font: AfpdsFont | undefined, cpi: number, isField: boolean, segmentLength: number): string {
	// A field is cut at the room it has on the grid: its columns, each 0.6 of the page's font
	// size, which in the field's own font size is 0.6 / scale
	const scale = font?.pointSize ? font.pointSize * cpi * 0.6 / 72 : 1;
	const drawn = fontSpanHtml(segmentHtml, font, cpi, '', isField ? segmentLength * 0.6 / scale : undefined);
	return drawn ? `<span class="pf-font-text">${drawn}</span><span class="pf-font-ghost">${segmentHtml}</span>` : segmentHtml;
};

/**
 * The printer file a source compiles into: the member's (or file's) name, and for an IBM i member
 * the library it's in. Undefined when the name can't be an IBM i object name.
 */
function printerFileOfSource(source: vscode.Uri): { name: string; library?: string } | undefined {
	const segments = source.path.split('/').filter(Boolean);
	const base = segments[segments.length - 1] ?? '';
	const name = base.replace(/\.[^.]*$/, '').toUpperCase();
	if (!/^[A-Z$#@][A-Z0-9$#@_.]{0,9}$/.test(name)) {return undefined;};
	const library = source.scheme === 'member' && segments.length >= 3 ? segments[segments.length - 3].toUpperCase() : undefined;
	return { name, library };
};

/** One line for a page setup, e.g. "*SCS · 66 x 132 · Overflow 60 · 6 LPI · 10 CPI". */
function describePageSetup(setup: PageSetup): string {
	return `${setup.devtype} · ${setup.rows} x ${setup.cols} · Overflow ${setup.overflow} · ${setup.lpi} LPI · ${setup.cpi} CPI · ${setup.uom}`;
};

/** Shows a menu with `activeId`'s entry highlighted (so a menu shown again stays where it was). */
function pickEntry<T extends vscode.QuickPickItem & { id?: string }>(entries: T[], activeId: string | undefined, title: string, placeholder: string): Promise<T | undefined> {
	return new Promise(resolve => {
		const quickPick = vscode.window.createQuickPick<T>();
		quickPick.title = title;
		quickPick.placeholder = placeholder;
		quickPick.items = entries;
		const active = entries.find(e => e.id !== undefined && e.id === activeId);
		if (active) {quickPick.activeItems = [active];};
		let chosen: T | undefined;
		quickPick.onDidAccept(() => {
			chosen = quickPick.selectedItems[0];
			quickPick.hide();
		});
		quickPick.onDidHide(() => {
			quickPick.dispose();
			resolve(chosen);
		});
		quickPick.show();
	});
};

/** Asks for one of `values`, the current one marked and highlighted. */
async function pickValue<T extends string | number>(values: T[], current: T, title: string): Promise<T | undefined> {
	const entries = values.map(v => ({ id: String(v), label: String(v), description: v === current ? 'current' : undefined, value: v }));
	const choice = await pickEntry(entries, String(current), title, 'Choose a value');
	return choice?.value;
};

/** Asks for a whole number from 1 to `max`. */
async function askNumber(title: string, current: number, max: number): Promise<number | undefined> {
	const text = await vscode.window.showInputBox({
		title,
		value: String(current),
		prompt: `From 1 to ${max}`,
		validateInput: value => {
			const n = Number(value);
			return Number.isInteger(n) && n >= 1 && n <= max ? undefined : `A whole number from 1 to ${max}`;
		}
	});
	return text === undefined ? undefined : Number(text);
};

/** e.g. "&TOP 1.5, &BOTTOM 2 (example)" — a record's program fields and their values. */
function describeProgramValues({ values, examples }: { values: ProgramValues; examples: string[] }): string {
	return Object.entries(values).map(([name, value]) => `&${name} ${value}${examples.includes(name) ? ' (example)' : ''}`).join(', ');
};

/** The printer's own line widths for BOX and LINE. */
const SPECIAL_LINE_WIDTHS = ['*NARROW', '*MEDIUM', '*WIDE'];

/** The largest measure of a BOX or LINE (IBM: 0 to 22.75 inches, 57.79 cm). */
function maxShapeMeasure(uom: string): number {
	return uom === '*CM' ? 57.79 : 22.75;
};

/** e.g. "7 boxes, 1 line" — a record's boxes and lines. */
function describeShapes(shapes: RecordShape[]): string {
	const boxes = shapes.filter(s => s.keyword === 'BOX').length;
	const lines = shapes.length - boxes;
	const parts = [boxes ? `${boxes} box${boxes === 1 ? '' : 'es'}` : '', lines ? `${lines} line${lines === 1 ? '' : 's'}` : ''].filter(Boolean);
	return parts.length > 0 ? parts.join(', ') : 'none';
};

/**
 * Asks for a box's or line's color: none, a color name, or *RGB red green blue (percentages,
 * 0 to 100). Keeps a color written another way (*CMYK...) when it's left as it is.
 * @returns The (*COLOR ...) group, undefined for none, or null when cancelled
 */
async function pickShapeColor(current: string | undefined): Promise<string | undefined | null> {
	type Entry = vscode.QuickPickItem & { id?: string };
	const names = Object.keys(COLOR_NAMES);
	const currentName = current?.match(/^\(\s*\*COLOR\s+([A-Z]{3})\s*\)$/i)?.[1]?.toUpperCase();
	const currentRgb = current?.match(/^\(\s*\*COLOR\s+\*RGB\s+([^)]*?)\s*\)$/i)?.[1];
	const picked = await pickEntry<Entry>([
		{ id: 'none', label: '(none)', description: 'black' },
		...names.map(name => ({ id: name, label: name })),
		{ id: 'rgb', label: '*RGB...', description: currentRgb ? `current: ${currentRgb}` : 'red, green and blue, each 0 to 100' }
	], currentRgb ? 'rgb' : currentName ?? (current ? undefined : 'none'), 'Color', current ? `Now: ${current}` : 'Now: none (black)');
	if (!picked?.id) {return null;};
	if (picked.id === 'none') {return undefined;};
	if (picked.id !== 'rgb') {return `(*COLOR ${picked.id})`;};
	const text = await vscode.window.showInputBox({
		title: '*RGB — red, green and blue',
		value: currentRgb ?? '',
		prompt: 'Three percentages, 0 to 100: 0 0 0 is black, 100 100 100 white (e.g. 95 95 95, a very light grey)',
		validateInput: value => {
			const levels = value.trim().split(/\s+/).map(Number);
			return levels.length === 3 && levels.every(n => Number.isInteger(n) && n >= 0 && n <= 100) ? undefined : 'Three whole numbers from 0 to 100';
		}
	});
	if (text === undefined) {return null;};
	return `(*COLOR *RGB ${text.trim().split(/\s+/).join(' ')})`;
};

/**
 * Before a record gets its first box or line: with BOX or LINE, every field and constant of the
 * record has to be placed with POSITION, and spacing keywords can't be used (IBM DDS). Says what
 * isn't so, and asks whether to add it anyway.
 */
async function confirmShapesInRecord(record: PrtfRecord, elements: PrtfElement[]): Promise<boolean> {
	const items = elements.filter((el): el is PrtfField | PrtfConstant =>
		(el.kind === 'field' || el.kind === 'constant') && el.recordname === record.name && !(el.kind === 'field' && el.programToSystem));
	const unplaced = items.filter(item => currentPositionArgs(item) === undefined).length;
	const spacing = [record, ...items].some(el => (el.attributes ?? []).some(attr => /\b(SPACEA|SPACEB|SKIPA|SKIPB)\(/i.test(attr.value)));
	if (unplaced === 0 && !spacing) {return true;};
	const problems = [
		unplaced > 0 ? `${unplaced} field(s) or constant(s) placed by Line and Position, not POSITION` : '',
		spacing ? 'spacing keywords (SPACEB, SKIPB...)' : ''
	].filter(Boolean).join(' and ');
	const answer = await vscode.window.showWarningMessage(
		`With BOX or LINE in a record, every field and constant has to be placed with POSITION, and spacing keywords can't be used. ${record.name} has ${problems}: CRTPRTF will reject it until they're changed.`,
		{ modal: true }, 'Add Anyway');
	return answer === 'Add Anyway';
};

/** Shows the Actions menu and runs the chosen entry. */
async function pickAndRun(actions: ActionItem[], title: string): Promise<void> {
	const choice = await vscode.window.showQuickPick(actions, { title, placeHolder: 'Choose an action' });
	await choice?.run?.();
};

function clampPageSize(value: unknown, fallback: number): number {
	const n = Number(value);
	if (!Number.isFinite(n) || n < 1) {return fallback;}
	return Math.min(Math.floor(n), 255);
};

/** Snaps a requested zoom to a multiple of 5 within 5–200; anything unusable keeps the fallback. */
function clampZoomPercent(value: unknown, fallback: number): number {
	const n = Number(value);
	if (!Number.isFinite(n)) {return fallback;}
	return Math.max(5, Math.min(200, Math.round(n / 5) * 5));
};
