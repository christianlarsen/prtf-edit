/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.edit-shapes.ts
*/

import * as vscode from 'vscode';
import { PrtfAttribute, PrtfRecord } from '../prtf-edit.model/prtf-edit.model';
import { findShapeKeywords, splitParameters } from '../prtf-edit.utils/prtf-edit.afpds-shapes';
import { recordAttrsAnchorLineIndex } from './prtf-edit.move-element';
import { deletableLineRange } from '../prtf-edit.utils/prtf-edit.edit-helpers';

/**
 * A BOX or LINE as its values, to edit one by one. Measures (and the width, when it isn't
 * *NARROW/*MEDIUM/*WIDE) are kept as written: a number in the file's unit, or &FIELD. `color` is
 * its (*COLOR ...) group as written, when it has one.
 */
export type ShapeDraft =
	| { keyword: 'BOX'; top: string; left: string; bottom: string; right: string; width: string; color?: string }
	| { keyword: 'LINE'; down: string; across: string; length: string; direction: '*HRZ' | '*VRT'; width: string; pad?: string; color?: string };

/** A shape of a record, where it is: the keyword as written, and the attribute (lines) it's in. */
export interface RecordShape {
	keyword: 'BOX' | 'LINE';
	text: string;
	attribute: PrtfAttribute;
};

/** The BOX and LINE keywords of a record, in source order. */
export function recordShapes(record: PrtfRecord): RecordShape[] {
	return (record.attributes ?? []).flatMap(attribute =>
		findShapeKeywords(attribute.value).map(found => ({ keyword: found.keyword, text: found.text, attribute })));
};

/** A new box or line: a box 1 inch (2.5 cm) down, a line across the page under it. */
export function newShapeDraft(keyword: 'BOX' | 'LINE', uom: string): ShapeDraft {
	const cm = uom === '*CM';
	return keyword === 'BOX'
		? { keyword, top: cm ? '2.5' : '1', left: cm ? '1.3' : '0.5', bottom: cm ? '5' : '2', right: cm ? '20' : '8', width: '*NARROW' }
		: { keyword, down: cm ? '2.5' : '1', across: cm ? '1.3' : '0.5', length: cm ? '19' : '7.5', direction: '*HRZ', width: '*NARROW' };
};

/** Reads a BOX's or LINE's parameters (what's inside its parentheses) into a draft. */
export function shapeDraftOf(keyword: 'BOX' | 'LINE', args: string): ShapeDraft {
	const parameters = splitParameters(args);
	const color = parameters.find(p => p.startsWith('('));
	const plain = parameters.filter(p => !p.startsWith('('));
	if (keyword === 'BOX') {
		const [top = '', left = '', bottom = '', right = '', width = '*NARROW'] = plain;
		return { keyword, top, left, bottom, right, width, color };
	};
	const [down = '', across = '', length = '', direction = '*HRZ', width = '*NARROW', pad] = plain;
	return { keyword, down, across, length, direction: direction.toUpperCase() === '*VRT' ? '*VRT' : '*HRZ', width, pad: pad?.toUpperCase(), color };
};

/** A draft as its keyword, e.g. "BOX(1 0.5 2 8 *NARROW (*COLOR RED))". */
export function shapeKeywordText(draft: ShapeDraft): string {
	const values = draft.keyword === 'BOX'
		? [draft.top, draft.left, draft.bottom, draft.right, draft.width]
		: [draft.down, draft.across, draft.length, draft.direction, draft.width, ...(draft.pad ? [draft.pad] : [])];
	return `${draft.keyword}(${[...values, ...(draft.color ? [draft.color] : [])].join(' ')})`;
};

/** Width of the keyword zone (positions 45 to 80). */
const KEYWORD_ZONE = 36;

/**
 * A keyword's text split into keyword-zone lines (positions 45 to 80), each but the last ending
 * in " +" (continued on the next line, at its first non-blank), split between words.
 * @returns The keyword-zone text of each line
 */
export function keywordZoneLines(text: string): string[] {
	const words = text.split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let current = '';
	for (const word of words) {
		const candidate = current ? `${current} ${word}` : word;
		// Room for " +" on a line that's continued
		if (current && candidate.length > KEYWORD_ZONE - 2) {
			lines.push(`${current} +`);
			current = word;
		} else {
			current = candidate;
		};
	};
	lines.push(current);
	return lines;
};

/** A source line with `zoneText` in its keyword zone, and `prefix` (positions 1 to 44: sequence,
 * A, conditioning indicators...) before it. */
function keywordLine(zoneText: string, prefix = ''): string {
	const start = (prefix.length >= 6 ? prefix : '     A').padEnd(44, ' ').substring(0, 44);
	return start + zoneText;
};

/**
 * Writes a record's box or line in the source: replaces `existing` with `newText`, removes it
 * (`newText` undefined), or adds `newText` after the record's keywords (`existing` undefined).
 * A keyword with its lines to itself is rewritten whole, split over as many lines as it takes;
 * one sharing its line with others is rewritten in that line, when it still fits.
 * @returns Why it couldn't be written, or undefined when it was put in `edit`
 */
export function writeShape(document: vscode.TextDocument, edit: vscode.WorkspaceEdit, record: PrtfRecord, existing: RecordShape | undefined, newText: string | undefined): string | undefined {
	if (!existing) {
		if (newText === undefined) {return undefined;};
		const anchor = document.lineAt(recordAttrsAnchorLineIndex(record)).range.end;
		edit.insert(document.uri, anchor, keywordZoneLines(newText).map(line => '\n' + keywordLine(line)).join(''));
		return undefined;
	};

	const { attribute } = existing;
	const first = attribute.lineIndex;
	const last = attribute.lastLineIndex ?? first;
	const alone = attribute.value.replace(/\s+/g, ' ').trim() === existing.text.replace(/\s+/g, ' ').trim();
	if (alone) {
		if (newText === undefined) {
			edit.delete(document.uri, deletableLineRange(document, first, last));
			return undefined;
		};
		const prefix = document.lineAt(first).text.substring(0, 44);
		const lines = keywordZoneLines(newText).map((line, i) => keywordLine(line, i === 0 ? prefix : undefined));
		const range = new vscode.Range(first, 0, last, document.lineAt(last).text.length);
		edit.replace(document.uri, range, lines.join('\n'));
		return undefined;
	};

	// Sharing its line with other keywords: only when it's all on that one line
	const lineText = document.lineAt(first).text;
	if (first !== last || !lineText.includes(existing.text)) {
		return `${existing.keyword} shares its lines with other keywords: change it in the source`;
	};
	const rewritten = newText === undefined
		? lineText.replace(` ${existing.text}`, '').replace(existing.text, '')
		: lineText.replace(existing.text, newText);
	if (rewritten.trimEnd().length > 80) {
		return `It doesn't fit on its line (past position 80): move the other keywords on that line to a line of their own first`;
	};
	edit.replace(document.uri, document.lineAt(first).range, rewritten.trimEnd());
	return undefined;
};
