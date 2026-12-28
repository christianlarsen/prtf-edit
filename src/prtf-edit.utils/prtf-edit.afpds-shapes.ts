/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.afpds-shapes.ts
*/

import { PrtfAttribute, PrtfElement } from '../prtf-edit.model/prtf-edit.model';

/**
 * Values for the program fields (&FIELD) that BOX, LINE and POSITION take a measure from, by
 * field name in uppercase, in the file's unit (UOM). The program sets them when it runs; the
 * preview uses ones given for it, or examples.
 */
export type ProgramValues = Record<string, number>;

/** A program field in a keyword's parameters: & and its name. */
const PROGRAM_FIELD = /&([A-Z0-9_#$@]+)/gi;

/** `args` with each program field that has a value in `values` replaced by it. */
function withProgramValues(args: string, values: ProgramValues | undefined): string {
	if (!values) {return args;};
	return args.replace(PROGRAM_FIELD, (whole, name: string) => {
		const value = values[name.toUpperCase()];
		return value !== undefined ? String(value) : whole;
	});
};

/** The program fields in a keyword's text, in uppercase, in order. */
function programFieldsIn(text: string): string[] {
	return [...text.matchAll(PROGRAM_FIELD)].map(match => match[1].toUpperCase());
};

/**
 * The program fields a record places something with: in its BOX and LINE, the place and size of
 * its AFPRSC, PAGSEG and OVERLAY (not their names or paths), and in the POSITION of its fields and
 * constants. Each once, in source order.
 */
export function programFieldsOfRecord(elements: PrtfElement[], recordName: string): string[] {
	const names = new Set<string>();
	for (const el of elements) {
		if (el.kind === 'record' && el.name === recordName) {
			for (const attr of el.attributes ?? []) {
				for (const found of findShapeKeywords(attr.value)) {
					programFieldsIn(found.args).forEach(name => names.add(name));
				};
				for (const found of findKeywordCalls(attr.value, RESOURCE_KEYWORDS)) {
					resourceMeasures(found.keyword as ResourceKeyword, splitParameters(found.args))
						.forEach(token => programFieldsIn(token).forEach(name => names.add(name)));
				};
			};
		};
		if ((el.kind === 'field' || el.kind === 'constant') && el.recordname === recordName) {
			for (const attr of el.attributes ?? []) {
				const position = attr.value.match(/(?:^|[\s)])POSITION\(([^)]*)\)/i);
				if (position) {programFieldsIn(position[1]).forEach(name => names.add(name));};
			};
		};
	};
	return [...names];
};

/**
 * The values a record's program fields are drawn with: the ones saved for the source, and an
 * example for each of the others — from 1 inch (2.5 cm) down the page, a quarter of an inch
 * (0.6 cm) apart in the order they're first used, so a box from &TOP to &BOTTOM has a height.
 * @param names - The record's program fields, in order (see programFieldsOfRecord)
 * @param saved - The values saved for the source
 * @param uom - The file's unit of measure, *INCH or *CM
 * @returns The values, and which of the names are examples
 */
export function recordProgramValues(names: string[], saved: ProgramValues, uom: string): { values: ProgramValues; examples: string[] } {
	const [start, step] = uom === '*CM' ? [2.5, 0.6] : [1, 0.25];
	const values: ProgramValues = {};
	const examples: string[] = [];
	for (const name of names) {
		if (saved[name] !== undefined) {
			values[name] = saved[name];
		} else {
			values[name] = Math.round((start + step * examples.length) * 1000) / 1000;
			examples.push(name);
		};
	};
	return { values, examples };
};

/**
 * A line width: a measure (in inches), or one of the special widths, which the preview draws a
 * fixed number of pixels wide (*NARROW 1, *MEDIUM 2, *WIDE 3) whatever the zoom. `fromEnd`: the
 * rectangle's top (or left) is where the width ends rather than where it starts, so it grows up
 * (or to the left) — a box's bottom and right edges, LINE's *TOP and *LEFT.
 */
export type ShapeWidth = ({ inches: number } | { px: number }) & { fromEnd?: boolean };

/** One filled rectangle of a BOX or LINE, in inches from the page's top-left corner. */
export interface ShapeRect {
	top: number;
	left: number;
	/** The rectangle's height: inches, or a line width (a horizontal edge or line) */
	height: number | ShapeWidth;
	/** The rectangle's width: inches, or a line width (a vertical edge or line) */
	width: number | ShapeWidth;
};

/** A BOX or LINE the preview can draw. */
export interface AfpdsShape {
	keyword: 'BOX' | 'LINE';
	/** The keyword as written, for the tooltip */
	text: string;
	lineIndex: number;
	/** A BOX is four edges (its width drawn on the inside); a LINE is one */
	rects: ShapeRect[];
	/** A CSS color for (*COLOR name), when one is given */
	color?: string;
};

const SPECIAL_WIDTHS: Record<string, number> = { '*NARROW': 1, '*MEDIUM': 2, '*WIDE': 3 };

/** DDS color names (as on COLOR) to CSS colors. */
const COLOR_NAMES: Record<string, string> = {
	BLK: '#000000', BLU: '#0000cc', BRN: '#8b4513', GRN: '#008000',
	PNK: '#e75480', RED: '#cc0000', TRQ: '#00a3a3', YLW: '#c9a400'
};

/**
 * Every BOX(...) and LINE(...) in `value` (a keyword area may hold several keywords), with what's
 * inside its parentheses — nested parentheses, such as (*COLOR RED), included.
 */
export function findShapeKeywords(value: string): { keyword: 'BOX' | 'LINE'; text: string; args: string }[] {
	const found: { keyword: 'BOX' | 'LINE'; text: string; args: string }[] = [];
	const pattern = /(?:^|[\s)])(BOX|LINE)\(/gi;
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(value)) !== null) {
		const keyword = match[1].toUpperCase() as 'BOX' | 'LINE';
		const open = match.index + match[0].length - 1;
		let depth = 0;
		let close = -1;
		for (let i = open; i < value.length; i++) {
			if (value[i] === '(') {depth++;};
			if (value[i] === ')') {depth--;};
			if (depth === 0) {close = i; break;};
		};
		if (close === -1) {break;};
		found.push({ keyword, text: value.substring(open - keyword.length, close + 1), args: value.substring(open + 1, close) });
		pattern.lastIndex = close + 1;
	};
	return found;
};

/** Splits a keyword's parameters on blanks, keeping a parenthesized group (*COLOR ...) as one
 * (and as its own, even with no blank before it). */
export function splitParameters(args: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const ch of args) {
		// A group right after another, with no blank between: "(*SIZE 1 2)(*ROTATION 90)"
		if (ch === '(' && depth === 0 && current) {parts.push(current); current = '';};
		if (ch === '(') {depth++;};
		if (ch === ')') {depth--;};
		if (/\s/.test(ch) && depth === 0) {
			if (current) {parts.push(current); current = '';};
		} else {
			current += ch;
		};
	};
	if (current) {parts.push(current);};
	return parts;
};

/**
 * A CSS color for a (*COLOR ...) parameter: a color name, *RGB red green blue or *CMYK cyan
 * magenta yellow black — each a percentage, 0 to 100, as IBM's COLOR keyword gives them (*RGB 0 0
 * 0 is black, 100 100 100 white). Undefined for anything else (*CIELAB, *HIGHLIGHT, which depends
 * on the printer), which is drawn black.
 */
function colorOf(parameters: string[]): string | undefined {
	const group = parameters.find(p => p.startsWith('('));
	const tokens = group?.replace(/^\(|\)$/g, '').trim().split(/\s+/).map(t => t.toUpperCase());
	if (!tokens || tokens[0] !== '*COLOR') {return undefined;};
	const levels = tokens.slice(2).map(Number);
	const valid = (count: number) => levels.length === count && levels.every(n => Number.isInteger(n) && n >= 0 && n <= 100);
	if (tokens[1] === '*RGB' && valid(3)) {
		return `rgb(${levels.map(n => Math.round(n * 2.55)).join(', ')})`;
	};
	if (tokens[1] === '*CMYK' && valid(4)) {
		const [c, m, y, k] = levels.map(n => n / 100);
		const channel = (ink: number) => Math.round(255 * (1 - ink) * (1 - k));
		return `rgb(${channel(c)}, ${channel(m)}, ${channel(y)})`;
	};
	return tokens.length === 2 ? COLOR_NAMES[tokens[1]] : undefined;
};

/**
 * Reads one BOX or LINE: undefined when it can't be drawn — a value from a program field (&FIELD)
 * with no value given for it, or a parameter missing or not valid.
 * @param toInches - Turns a measure in the file's unit (UOM) into inches
 * @param values - Values for its program fields
 */
export function parseShape(keyword: 'BOX' | 'LINE', text: string, args: string, lineIndex: number, toInches: (value: number) => number, values?: ProgramValues): AfpdsShape | undefined {
	args = withProgramValues(args, values);
	if (args.includes('&')) {return undefined;};
	const parameters = splitParameters(args);
	const measure = (token: string | undefined): number | undefined => {
		if (token === undefined || !/^\d*\.?\d+$/.test(token)) {return undefined;};
		return toInches(Number(token));
	};
	const lineWidth = (token: string | undefined): ShapeWidth | undefined => {
		const special = token ? SPECIAL_WIDTHS[token.toUpperCase()] : undefined;
		if (special !== undefined) {return { px: special };};
		const inches = measure(token);
		return inches !== undefined && inches > 0 ? { inches } : undefined;
	};
	const color = colorOf(parameters);

	if (keyword === 'BOX') {
		const [d1, a1, d2, a2] = parameters.slice(0, 4).map(measure);
		const width = lineWidth(parameters[4]);
		if (d1 === undefined || a1 === undefined || d2 === undefined || a2 === undefined || !width) {return undefined;};
		const top = Math.min(d1, d2);
		const left = Math.min(a1, a2);
		const height = Math.abs(d2 - d1);
		const across = Math.abs(a2 - a1);
		// The line width is drawn on the inside of the box: its edges, each that wide, end at its
		// outer border. The bottom and right edges are placed by their far side (see ShapeRect).
		return {
			keyword, text, lineIndex, color,
			rects: [
				{ top, left, height: width, width: across },
				{ top: top + height, left, height: { ...width, fromEnd: true }, width: across },
				{ top, left, height, width },
				{ top, left: left + across, height, width: { ...width, fromEnd: true } }
			]
		};
	};

	const down = measure(parameters[0]);
	const across = measure(parameters[1]);
	const length = measure(parameters[2]);
	const direction = parameters[3]?.toUpperCase();
	const width = lineWidth(parameters[4]);
	const pad = parameters[5] && !parameters[5].startsWith('(') ? parameters[5].toUpperCase() : undefined;
	if (down === undefined || across === undefined || length === undefined || !width) {return undefined;};
	if (direction === '*HRZ') {
		// The width grows below the point (*BOT, the default) or above it (*TOP)
		const height = pad === '*TOP' ? { ...width, fromEnd: true } : width;
		return { keyword, text, lineIndex, color, rects: [{ top: down, left: across, height, width: length }] };
	};
	if (direction === '*VRT') {
		// The width grows to the right of the point (*RIGHT, the default) or to its left (*LEFT)
		const lineWidthAcross = pad === '*LEFT' ? { ...width, fromEnd: true } : width;
		return { keyword, text, lineIndex, color, rects: [{ top: down, left: across, height: length, width: lineWidthAcross }] };
	};
	return undefined;
};

/**
 * The BOX and LINE keywords of a record's attributes that the preview can draw, and those it
 * can't (from a program field, or not valid) by keyword name.
 * @param isActive - Whether an attribute's option indicators let it apply
 * @param uom - The file's unit of measure, *INCH or *CM
 * @param values - Values for the program fields they take a measure from
 */
export function collectAfpdsShapes(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean, uom: string, values?: ProgramValues): { shapes: AfpdsShape[]; notDrawn: string[] } {
	const toInches = (value: number) => uom === '*CM' ? value / 2.54 : value;
	const shapes: AfpdsShape[] = [];
	const notDrawn = new Set<string>();
	for (const attr of attributes) {
		for (const found of findShapeKeywords(attr.value)) {
			const shape = parseShape(found.keyword, found.text, found.args, attr.lineIndex, toInches, values);
			if (!shape) {
				notDrawn.add(found.keyword);
				continue;
			};
			if (isActive(attr)) {shapes.push(shape);};
		};
	};
	return { shapes, notDrawn: [...notDrawn] };
};

// ---- AFPRSC, PAGSEG and OVERLAY: what they place on the page, as a box where it goes ----

const RESOURCE_KEYWORDS = ['AFPRSC', 'PAGSEG', 'OVERLAY'] as const;
type ResourceKeyword = typeof RESOURCE_KEYWORDS[number];

/**
 * How big the box is drawn when the keyword doesn't say: a page segment, an overlay or an image
 * at its own size, which is in the object or the file, not in the source (inches).
 */
export const RESOURCE_UNKNOWN_SIZE = { width: 1.5, height: 1.0 };

/** An image, page segment or overlay the record places on the page. */
export interface AfpdsResource {
	keyword: ResourceKeyword;
	/** The keyword as written, for the tooltip */
	text: string;
	lineIndex: number;
	/** What it places: lib/name for PAGSEG and OVERLAY, the file name for AFPRSC, as written */
	name: string;
	/** AFPRSC's object type (*JFIF, *TIFF, *PDFSPO...) */
	type?: string;
	/** AFPRSC's (*PATH ...), when given */
	path?: string;
	/** Its top-left corner and size, in inches from the page's top-left corner */
	top: number;
	left: number;
	width: number;
	height: number;
	/** False when the size isn't in the source: drawn at RESOURCE_UNKNOWN_SIZE */
	sizeKnown: boolean;
	/** 0, 90, 180 or 270 */
	rotation: number;
};

/**
 * Each call of one of `keywords` in a keyword line, with its text and parameters (nested
 * parentheses kept: AFPRSC's (*SIZE ...) groups).
 */
function findKeywordCalls(value: string, keywords: readonly string[]): { keyword: string; text: string; args: string }[] {
	const found: { keyword: string; text: string; args: string }[] = [];
	const pattern = new RegExp(`(?:^|[\\s)])(${keywords.join('|')})\\(`, 'gi');
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(value)) !== null) {
		const keyword = match[1].toUpperCase();
		const open = match.index + match[0].length - 1;
		let depth = 0;
		let close = -1;
		for (let i = open; i < value.length; i++) {
			if (value[i] === '(') {depth++;};
			if (value[i] === ')') {depth--;};
			if (depth === 0) {close = i; break;};
		};
		if (close === -1) {break;};
		found.push({ keyword, text: value.substring(open - keyword.length, close + 1), args: value.substring(open + 1, close) });
		pattern.lastIndex = close + 1;
	};
	return found;
};

/** The parenthesized group of `parameters` that starts with `name`, its values after it. */
function groupValues(parameters: string[], name: string): string[] | undefined {
	const group = parameters.find(p => p.startsWith('(') && p.replace(/^\(\s*/, '').toUpperCase().startsWith(name));
	return group?.replace(/^\(|\)$/g, '').trim().split(/\s+/).slice(1);
};

/**
 * The measures of a resource keyword, as written: its place down and across, then its size when
 * given (IBM DDS: AFPRSC(name type down across (*SIZE width height) ...), PAGSEG(lib/name down
 * across (*SIZE height width) ...), OVERLAY(lib/name down across ...), which has no size).
 */
function resourceMeasures(keyword: ResourceKeyword, parameters: string[]): string[] {
	const place = keyword === 'AFPRSC' ? parameters.slice(2, 4) : parameters.slice(1, 3);
	return [...place, ...(keyword !== 'OVERLAY' ? groupValues(parameters, '*SIZE') ?? [] : [])];
};

/**
 * Reads one AFPRSC, PAGSEG or OVERLAY: undefined when it can't be placed — a measure from a
 * program field with no value given for it, or not valid.
 */
export function parseResource(keyword: ResourceKeyword, text: string, args: string, lineIndex: number, toInches: (value: number) => number, values?: ProgramValues): AfpdsResource | undefined {
	const parameters = splitParameters(args);
	const measure = (token: string | undefined): number | undefined => {
		const value = token !== undefined ? withProgramValues(token, values) : undefined;
		if (value === undefined || !/^\d*\.?\d+$/.test(value)) {return undefined;};
		return toInches(Number(value));
	};
	const placeAt = keyword === 'AFPRSC' ? 2 : 1;
	const top = measure(parameters[placeAt]);
	const left = measure(parameters[placeAt + 1]);
	if (top === undefined || left === undefined) {return undefined;};

	// *SIZE is width then height in AFPRSC, height then width in PAGSEG
	const size = keyword !== 'OVERLAY' ? groupValues(parameters, '*SIZE')?.map(measure) : undefined;
	const [width, height] = size?.length === 2 && size.every(n => n !== undefined && n > 0)
		? (keyword === 'AFPRSC' ? [size[0]!, size[1]!] : [size[1]!, size[0]!])
		: [undefined, undefined];
	const rotationValue = Number(withProgramValues(groupValues(parameters, '*ROTATION')?.[0] ?? '0', values));
	const rotation = [90, 180, 270].includes(rotationValue) ? rotationValue : 0;
	const sizeKnown = width !== undefined && height !== undefined;
	const [w, h] = sizeKnown ? [width!, height!] : [RESOURCE_UNKNOWN_SIZE.width, RESOURCE_UNKNOWN_SIZE.height];
	// Turned a quarter, it takes the other way round on the page
	const turned = rotation === 90 || rotation === 270;
	const path = keyword === 'AFPRSC' ? groupValues(parameters, '*PATH')?.join(' ') : undefined;
	return {
		keyword, text, lineIndex,
		name: parameters[0] ?? '',
		type: keyword === 'AFPRSC' ? parameters[1]?.toUpperCase() : undefined,
		path: path && path.toUpperCase() !== '*NONE' ? path : undefined,
		top, left,
		width: turned ? h : w,
		height: turned ? w : h,
		sizeKnown, rotation
	};
};

/**
 * The AFPRSC, PAGSEG and OVERLAY keywords of a record's attributes that the preview can place,
 * and those it can't, by keyword name (see collectAfpdsShapes).
 */
export function collectAfpdsResources(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean, uom: string, values?: ProgramValues): { resources: AfpdsResource[]; notDrawn: string[] } {
	const toInches = (value: number) => uom === '*CM' ? value / 2.54 : value;
	const resources: AfpdsResource[] = [];
	const notDrawn = new Set<string>();
	for (const attr of attributes) {
		for (const found of findKeywordCalls(attr.value, RESOURCE_KEYWORDS)) {
			const resource = parseResource(found.keyword as ResourceKeyword, found.text, found.args, attr.lineIndex, toInches, values);
			if (!resource) {
				notDrawn.add(found.keyword);
				continue;
			};
			if (isActive(attr)) {resources.push(resource);};
		};
	};
	return { resources, notDrawn: [...notDrawn] };
};

/** Where POSITION puts a field: its two measures as written, in the file's unit (UOM). */
export interface AfpdsPosition {
	down: number;
	across: number;
	/** The keyword as written, e.g. "POSITION(1.4 1.2)" */
	text: string;
};

/**
 * The POSITION keyword among a field's attributes: its measures; 'program' when they can't be
 * known here — from a program field (&FIELD, known only when the program runs) with no value
 * given for it, or not a number; undefined when there's none.
 * @param isActive - Whether an attribute's option indicators let it apply
 * @param values - Values for its program fields
 */
export function findPosition(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean = () => true, values?: ProgramValues): AfpdsPosition | 'program' | undefined {
	for (const attr of attributes) {
		if (!isActive(attr)) {continue;};
		const match = attr.value.match(/(?:^|[\s)])POSITION\(\s*([^\s)]+)\s+([^\s)]+)\s*\)/i);
		if (!match) {continue;};
		const [down, across] = [match[1], match[2]].map(token => Number(withProgramValues(token, values)));
		if (!Number.isFinite(down) || !Number.isFinite(across)) {return 'program';};
		return { down, across, text: match[0].trim().replace(/^\)/, '') };
	};
	return undefined;
};

/**
 * The typeface the preview draws a font in, as CSS: its family, and whether bold or italic. A
 * uniformly spaced font that isn't scalable has its pitch: it prints at that many characters per
 * inch, whatever point size is asked (IBM: CPI = 120 / point size).
 */
interface Typeface {
	family: 'sans' | 'serif' | 'mono';
	bold?: boolean;
	italic?: boolean;
	cpi?: number;
};

/**
 * Font identifiers (FGID) whose typeface the preview knows, from IBM's font table (Printer Device
 * Programming). Any other is drawn in the page's own font, at its point size when one is given.
 */
const TYPEFACES: Record<number, Typeface> = {
	// Typographic, scalable
	2304: { family: 'sans' },
	2305: { family: 'sans', bold: true },
	2306: { family: 'sans', italic: true },
	2307: { family: 'sans', bold: true, italic: true },
	2308: { family: 'serif' },
	2309: { family: 'serif', bold: true },
	2310: { family: 'serif', italic: true },
	2311: { family: 'serif', bold: true, italic: true },
	34103: { family: 'sans' },
	33335: { family: 'sans' },
	20224: { family: 'sans', bold: true },
	// Typographic
	5687: { family: 'serif' },
	5707: { family: 'serif', bold: true },
	4407: { family: 'serif' },
	4919: { family: 'serif' },
	4939: { family: 'serif', bold: true },
	// Uniformly spaced, scalable
	416: { family: 'mono' },
	// Uniformly spaced, at their pitch
	11: { family: 'mono', cpi: 10 },
	12: { family: 'mono', cpi: 10 },
	18: { family: 'mono', italic: true, cpi: 10 },
	40: { family: 'mono', cpi: 10 },
	66: { family: 'mono', cpi: 12 },
	85: { family: 'mono', cpi: 12 },
	87: { family: 'mono', cpi: 12 },
	110: { family: 'mono', bold: true, cpi: 12 },
	111: { family: 'mono', bold: true, cpi: 12 },
	222: { family: 'mono', cpi: 15 },
	252: { family: 'mono', cpi: 17 }
};

/** How the preview draws a FONT: its typeface when known, and its size in points when given. */
export interface AfpdsFont {
	fgid: number;
	/** The height in points of (*POINTSIZE height [width]) */
	pointSize?: number;
	typeface?: Typeface;
};

/**
 * The FONT keyword among a field's (or record's) attributes: FONT(identifier [(*POINTSIZE height
 * [width])]). Undefined when there's none, or it's not a font identifier (*VECTOR, a program
 * field...).
 * @param isActive - Whether an attribute's option indicators let it apply
 */
export function findFont(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean = () => true): AfpdsFont | undefined {
	for (const attr of attributes) {
		if (!isActive(attr)) {continue;};
		const match = attr.value.match(/(?:^|[\s)])FONT\(\s*(\d+)\s*(?:\(\s*\*POINTSIZE\s+(\d*\.?\d+)[^)]*\))?\s*\)/i);
		if (!match) {continue;};
		const fgid = Number(match[1]);
		const typeface = TYPEFACES[fgid];
		const asked = match[2] !== undefined && Number(match[2]) > 0 ? Number(match[2]) : undefined;
		// A font at a fixed pitch ignores the point size asked: its size is its pitch's
		const pointSize = typeface?.cpi ? +(120 / typeface.cpi).toFixed(2) : asked;
		return { fgid, pointSize, typeface };
	};
	return undefined;
};


// BAR CODES

/** How a bar code looks: bars, or one of the 2D symbols. */
export type BarcodeShape = 'linear' | 'postal' | 'qr' | 'datamatrix' | 'pdf417' | 'maxicode';

/**
 * A field (or constant) printed as a bar code, BARCODE(bar-code-ID [height] ...), as the preview
 * draws it: where the field is, its upper left corner, at this size (before *VRT turns it). What
 * isn't in the source is taken from what the printer did with the defaults (see BARCODE_DEFAULTS),
 * and marked approximate.
 */
export interface AfpdsBarcode {
	/** The bar code ID, as a name (a numeric ID is named too): CODE128, QRCODE, ... */
	id: string;
	shape: BarcodeShape;
	/** Width in inches, along the bars */
	width: number;
	/** Height: in print lines (BARCODE(id 2)), or in inches (BARCODE(id (2.0 *UOM)), or a default) */
	height: { lines: number } | { inches: number };
	/** False when its size had to be guessed */
	sizeKnown: boolean;
	/** The human-readable text: under the bars, over them, or none (2D symbols have none) */
	hri: 'below' | 'top' | 'none';
	/** *VRT: turned 90°, it runs down the page from its place, the bars to the left of it */
	vertical: boolean;
	/** Something in the source that may keep it from printing */
	warning?: string;
};

/**
 * What a printer does when the source leaves it out, as measured from a spooled file
 * (DEVTYPE *AFPDS, printed to PDF): the narrow bar of a linear code, a 2D module, PDF417's
 * module, and the height of a linear code with none given.
 */
export const BARCODE_DEFAULTS = { module: 0.0135, module2d: 0.0215, pdf417Module: 0.01, height: 1.25, ratio: 2.25 };

/** The bar code IDs by their numeric ID (IBM DDS, BARCODE keyword, table 1). */
const BARCODE_NUMERIC_IDS: Record<number, string> = {
	1: 'CODE3OF9', 2: 'MSI', 3: 'UPCA', 5: 'UPCE', 6: 'UPC2', 7: 'UPC5', 8: 'EAN8', 9: 'EAN13',
	10: 'INDUST2OF5', 11: 'MATRIX2OF5', 12: 'INTERL2OF5', 13: 'CODEABAR', 17: 'CODE128', 22: 'EAN2',
	23: 'EAN5', 24: 'POSTNET', 26: 'RM4SCC', 27: 'JPBC', 28: 'DATAMATRIX', 29: 'MAXICODE', 30: 'PDF417',
	31: 'AP4SCC', 32: 'QRCODE', 33: 'CODE93', 34: 'INTELMAIL', 35: 'REDTAG', 36: 'DATABAR'
};

/** Linear codes of a fixed number of modules, whatever the data: so their width is known. */
const FIXED_MODULES: Record<string, number> = { EAN13: 95, UPCA: 95, EAN8: 67, UPCE: 51, EAN2: 20, UPC2: 20, EAN5: 47, UPC5: 47, DATABAR: 96 };

/** Postal codes: bars of their own height and pitch, the bars per character. */
const POSTAL: Record<string, { barsPerChar: number; extra: number; height: number }> = {
	POSTNET: { barsPerChar: 5, extra: 2, height: 0.125 }, RM4SCC: { barsPerChar: 4, extra: 2, height: 0.2 },
	DUTCHKIX: { barsPerChar: 4, extra: 0, height: 0.2 }, AP4SCC: { barsPerChar: 3, extra: 4, height: 0.2 },
	JPBC: { barsPerChar: 3, extra: 4, height: 0.15 }, INTELMAIL: { barsPerChar: 0, extra: 65, height: 0.15 }
};
const POSTAL_PITCH = 0.045;

/** QR Code: the bytes each version holds, at error correction L, M, Q and H (versions 1 to 40). */
const QR_BYTES: number[][] = [
	[17, 14, 11, 7], [32, 26, 20, 14], [53, 42, 32, 24], [78, 62, 46, 34], [106, 84, 60, 44], [134, 106, 74, 58],
	[154, 122, 86, 64], [192, 152, 108, 84], [230, 180, 130, 98], [271, 213, 151, 119], [321, 251, 177, 137],
	[367, 287, 203, 155], [425, 331, 241, 177], [458, 362, 258, 194], [520, 412, 292, 220], [586, 450, 322, 250],
	[644, 504, 364, 280], [718, 560, 394, 310], [792, 624, 442, 338], [858, 666, 482, 382], [929, 711, 509, 403],
	[1003, 779, 565, 439], [1091, 857, 611, 461], [1171, 911, 661, 511], [1273, 997, 715, 535], [1367, 1059, 751, 593],
	[1465, 1125, 805, 625], [1528, 1190, 868, 658], [1628, 1264, 908, 698], [1732, 1370, 982, 742], [1840, 1452, 1030, 790],
	[1952, 1538, 1112, 842], [2068, 1628, 1168, 898], [2188, 1722, 1228, 958], [2303, 1809, 1283, 983], [2431, 1911, 1351, 1051],
	[2563, 1989, 1423, 1093], [2699, 2099, 1499, 1139], [2809, 2213, 1579, 1219], [2953, 2331, 1663, 1273]
];

/** Data Matrix: the square sizes, and the characters each holds (about one a codeword). */
const DATAMATRIX_SIZES: [number, number][] = [
	[10, 3], [12, 5], [14, 8], [16, 12], [18, 18], [20, 22], [22, 30], [24, 36], [26, 44], [32, 62], [36, 86], [40, 114],
	[44, 144], [48, 174], [52, 204], [64, 280], [72, 368], [80, 456], [88, 576], [96, 696], [104, 816], [120, 1050], [132, 1304], [144, 1558]
];

/** The modules across a linear code that depends on its data, `length` characters long. */
function linearModules(id: string, length: number, ratio: number): number {
	switch (id) {
		case 'CODE128': return 11 * (length + 2) + 13;
		case 'CODE3OF9': return (length + 2) * (7 + 3 * ratio) - 1;
		case 'CODEABAR': return (length + 2) * (7 + 2 * ratio) - 1;
		case 'CODE93': return 9 * (length + 4) + 1;
		case 'INTERL2OF5': return length * (3 + 2 * ratio) + 6 + ratio;
		default: return length * 14 + 20; // MSI, INDUST2OF5, MATRIX2OF5, REDTAG: roughly
	};
};

/** A number parameter, or undefined when it isn't one. */
const numberOf = (token: string | undefined): number | undefined => token !== undefined && /^\d*\.?\d+$/.test(token) ? Number(token) : undefined;

/**
 * A bar code, from BARCODE's parameters (IBM DDS: BARCODE(bar-code-ID [height] [*HRZ | *VRT]
 * [*HRI | *HRITOP | *NOHRI] [*AST | *NOAST] [modifier] [(*WIDTH w)] [(*SWIDTH s)] [(*RATIO r)]
 * [(*PDF417 ...)] [(*DATAMATRIX ...)] [(*MAXICODE ...)] [(*QRCODE ...)])).
 * @param length - How many characters it prints: the field's length (the printer encodes all of it,
 *   trailing blanks too, unless *TRIM) or the constant's
 * @param toInches - A measure in the file's unit (UOM) in inches
 */
export function parseBarcode(args: string, length: number, toInches: (value: number) => number): AfpdsBarcode | undefined {
	const parameters = splitParameters(args);
	const first = parameters[0]?.toUpperCase();
	if (!first) {return undefined;};
	const id = numberOf(first) !== undefined ? BARCODE_NUMERIC_IDS[Number(first)] ?? first : first;
	const flags = parameters.map(p => p.toUpperCase());
	const group = (name: string) => groupValues(flags, name);

	// The height: print lines, or (n *UOM); none, the printer's own
	const heightGroup = flags[1]?.startsWith('(') ? flags[1].replace(/^\(|\)$/g, '').trim().split(/\s+/) : undefined;
	const lines = numberOf(flags[1]);
	const uomHeight = heightGroup && heightGroup[1] === '*UOM' ? numberOf(heightGroup[0]) : undefined;
	const givenHeight: AfpdsBarcode['height'] | undefined = lines !== undefined ? { lines }
		: uomHeight !== undefined ? { inches: toInches(uomHeight) } : undefined;

	const module = numberOf(group('*WIDTH')?.[0]);
	const symbolWidth = numberOf(group('*SWIDTH')?.[0]);
	const ratio = numberOf(group('*RATIO')?.[0]) ?? BARCODE_DEFAULTS.ratio;
	const vertical = flags.includes('*VRT');
	const hri = flags.includes('*NOHRI') ? 'none' : flags.includes('*HRITOP') ? 'top' : 'below';
	const withSymbolWidth = (width: number) => symbolWidth ? symbolWidth : width;

	if (id === 'QRCODE') {
		const [versionToken, levelToken] = group('*QRCODE') ?? [];
		const level = Math.min(3, Math.max(0, numberOf(levelToken) ?? 1));
		let version = numberOf(versionToken) ?? 0;
		if (version < 1 || version > 40) {
			// 0: the smallest that holds the data
			const fits = QR_BYTES.findIndex(bytes => bytes[level] >= length);
			version = fits === -1 ? 40 : fits + 1;
		};
		const side = withSymbolWidth((17 + 4 * version) * (module ?? BARCODE_DEFAULTS.module2d));
		const modifier = flags.find(f => /^X'[0-9A-F]{2}'$/.test(f));
		const warning = modifier === "X'02'" ? undefined : "QRCODE without the modifier X'02': it may not print";
		return { id, shape: 'qr', width: side, height: { inches: side }, sizeKnown: symbolWidth !== undefined, hri: 'none', vertical, warning };
	};
	if (id === 'DATAMATRIX') {
		const [columnsToken, rowsToken] = group('*DATAMATRIX') ?? [];
		let columns = numberOf(columnsToken);
		let rows = numberOf(rowsToken);
		const given = columns !== undefined && rows !== undefined;
		if (!given) {
			const fits = DATAMATRIX_SIZES.find(([, holds]) => holds >= length) ?? DATAMATRIX_SIZES[DATAMATRIX_SIZES.length - 1];
			columns = rows = fits[0];
		};
		const size = module ?? BARCODE_DEFAULTS.module2d;
		const width = withSymbolWidth(columns! * size);
		return { id, shape: 'datamatrix', width, height: { inches: width * rows! / columns! }, sizeKnown: given || symbolWidth !== undefined, hri: 'none', vertical };
	};
	if (id === 'PDF417') {
		const [columnsToken, rowsToken, securityToken] = group('*PDF417') ?? [];
		const columns = numberOf(columnsToken) ?? 5;
		const security = numberOf(securityToken) ?? 2;
		// *MIN or none: as few rows as hold the data (about 1.8 characters a codeword) and its
		// error correction
		const rows = numberOf(rowsToken) ?? Math.min(90, Math.max(3, Math.ceil((Math.ceil(length / 1.8) + 2 ** (security + 1) + 1) / columns)));
		const size = module ?? BARCODE_DEFAULTS.pdf417Module;
		const rowHeight = givenHeight ? givenHeight : { inches: 3 * size };
		const height = 'lines' in rowHeight ? { lines: rowHeight.lines * rows } : { inches: rowHeight.inches * rows };
		return { id, shape: 'pdf417', width: withSymbolWidth((17 * columns + 69) * size), height, sizeKnown: false, hri: 'none', vertical };
	};
	if (id === 'MAXICODE') {
		return { id, shape: 'maxicode', width: 1.11, height: { inches: 1.054 }, sizeKnown: true, hri: 'none', vertical };
	};
	const postal = POSTAL[id === 'POSTNET' ? 'POSTNET' : id];
	if (postal) {
		const bars = postal.barsPerChar * length + postal.extra;
		return { id, shape: 'postal', width: bars * POSTAL_PITCH, height: { inches: postal.height }, sizeKnown: false, hri: 'none', vertical };
	};
	const modules = FIXED_MODULES[id] ?? linearModules(id, length, ratio);
	const width = withSymbolWidth(modules * (module ?? BARCODE_DEFAULTS.module));
	const sizeKnown = givenHeight !== undefined && (symbolWidth !== undefined || FIXED_MODULES[id] !== undefined);
	return { id, shape: 'linear', width, height: givenHeight ?? { inches: BARCODE_DEFAULTS.height }, sizeKnown, hri, vertical };
};

/**
 * The bar code an item prints as: its BARCODE keyword, when one is active.
 * @param length - How many characters it prints (see parseBarcode)
 */
export function findBarcode(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean, length: number, uom: string): AfpdsBarcode | undefined {
	const toInches = (value: number) => uom === '*CM' ? value / 2.54 : value;
	for (const attr of attributes) {
		if (!isActive(attr)) {continue;};
		const found = findKeywordCalls(attr.value, ['BARCODE'])[0];
		if (found) {return parseBarcode(found.args, length, toInches);};
	};
	return undefined;
};
