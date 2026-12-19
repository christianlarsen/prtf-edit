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
 * The program fields a record places something with: in its BOX and LINE, and in the POSITION of
 * its fields and constants. Each once, in source order.
 */
export function programFieldsOfRecord(elements: PrtfElement[], recordName: string): string[] {
	const names = new Set<string>();
	for (const el of elements) {
		if (el.kind === 'record' && el.name === recordName) {
			for (const attr of el.attributes ?? []) {
				for (const found of findShapeKeywords(attr.value)) {
					programFieldsIn(found.args).forEach(name => names.add(name));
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

/** Splits a keyword's parameters on blanks, keeping a parenthesized group (*COLOR ...) as one. */
export function splitParameters(args: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const ch of args) {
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
	2308: { family: 'serif' }, 2309: { family: 'serif' }, 2310: { family: 'serif' }, 2311: { family: 'serif' },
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

