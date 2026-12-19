/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.afpds-shapes.ts
*/

import { PrtfAttribute } from '../prtf-edit.model/prtf-edit.model';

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
function splitParameters(args: string): string[] {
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
 * magenta yellow black (each 0 to 255). Undefined for anything else (*CIELAB, *HIGHLIGHT), which
 * is drawn black.
 */
function colorOf(parameters: string[]): string | undefined {
	const group = parameters.find(p => p.startsWith('('));
	const tokens = group?.replace(/^\(|\)$/g, '').trim().split(/\s+/).map(t => t.toUpperCase());
	if (!tokens || tokens[0] !== '*COLOR') {return undefined;};
	const levels = tokens.slice(2).map(Number);
	const valid = (count: number) => levels.length === count && levels.every(n => Number.isInteger(n) && n >= 0 && n <= 255);
	if (tokens[1] === '*RGB' && valid(3)) {
		return `rgb(${levels.join(', ')})`;
	};
	if (tokens[1] === '*CMYK' && valid(4)) {
		const [c, m, y, k] = levels.map(n => n / 255);
		const channel = (ink: number) => Math.round(255 * (1 - ink) * (1 - k));
		return `rgb(${channel(c)}, ${channel(m)}, ${channel(y)})`;
	};
	return tokens.length === 2 ? COLOR_NAMES[tokens[1]] : undefined;
};

/**
 * Reads one BOX or LINE: undefined when it can't be drawn — a value from a program field (&FIELD),
 * or a parameter missing or not valid.
 * @param toInches - Turns a measure in the file's unit (UOM) into inches
 */
export function parseShape(keyword: 'BOX' | 'LINE', text: string, args: string, lineIndex: number, toInches: (value: number) => number): AfpdsShape | undefined {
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
 */
export function collectAfpdsShapes(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean, uom: string): { shapes: AfpdsShape[]; notDrawn: string[] } {
	const toInches = (value: number) => uom === '*CM' ? value / 2.54 : value;
	const shapes: AfpdsShape[] = [];
	const notDrawn = new Set<string>();
	for (const attr of attributes) {
		for (const found of findShapeKeywords(attr.value)) {
			const shape = parseShape(found.keyword, found.text, found.args, attr.lineIndex, toInches);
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
 * known here — from a program field (&FIELD, known only when the program runs), or not a number;
 * undefined when there's none.
 * @param isActive - Whether an attribute's option indicators let it apply
 */
export function findPosition(attributes: PrtfAttribute[], isActive: (attr: PrtfAttribute) => boolean = () => true): AfpdsPosition | 'program' | undefined {
	for (const attr of attributes) {
		if (!isActive(attr)) {continue;};
		const match = attr.value.match(/(?:^|[\s)])POSITION\(\s*([^\s)]+)\s+([^\s)]+)\s*\)/i);
		if (!match) {continue;};
		if (match[1].startsWith('&') || match[2].startsWith('&')) {return 'program';};
		const down = Number(match[1]);
		const across = Number(match[2]);
		if (!Number.isFinite(down) || !Number.isFinite(across)) {return 'program';};
		return { down, across, text: match[0].trim().replace(/^\)/, '') };
	};
	return undefined;
};
