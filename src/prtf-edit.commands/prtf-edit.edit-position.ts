/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.edit-position.ts
*/

import * as vscode from 'vscode';
import { ExtensionState } from '../prtf-edit.states/state';
import { PrtfConstant, PrtfField } from '../prtf-edit.model/prtf-edit.model';
import { applyOrInsertKeyword } from './prtf-edit.edit-attributes';

/** POSITION(down across), anywhere on a line, with one leading blank so replacing it keeps the
 * spacing. Left boundary as on FONT: a Position value can abut the keyword zone with no blank. */
export const POSITION_PATTERN = /\s?(?:\b|(?<=\d))POSITION\(\s*[^)]*\)/i;

/** The largest measure POSITION takes, by unit of measure (IBM: 0 to 22.75 inches, 57.79 cm). */
export function maxPositionMeasure(uom: string): number {
	return uom === '*CM' ? 57.79 : 22.75;
};

/**
 * Reads what was typed for POSITION: two values, down and across, each a measure in the file's
 * unit or a program field (&FIELD) the program sets. A decimal comma is taken as a point.
 * @returns The keyword's text, e.g. "POSITION(1.130 0.210)", or why it isn't valid
 */
export function parsePositionInput(input: string, uom: string): { keyword: string } | { error: string } {
	const max = maxPositionMeasure(uom);
	const tokens = input.trim().split(/\s+/).filter(Boolean);
	if (tokens.length !== 2) {
		return { error: 'Two values: down and across (e.g. 1.5 0.25)' };
	};
	const values: string[] = [];
	for (const token of tokens) {
		const value = parseMeasureToken(token, uom, max);
		if (typeof value !== 'string') {return value;};
		values.push(value);
	};
	return { keyword: `POSITION(${values.join(' ')})` };
};

/**
 * One measure of an AFPDS keyword (POSITION, BOX, LINE), as typed: a number from 0 to `max` in
 * the file's unit (a decimal comma taken as a point), or a program field (&FIELD) the program
 * sets, uppercased.
 * @returns The value to write, or why it isn't valid
 */
export function parseMeasureToken(token: string, uom: string, max = maxPositionMeasure(uom)): string | { error: string } {
	token = token.trim();
	if (token.startsWith('&')) {
		return /^&[A-Z$#@][A-Z0-9_$#@]{0,9}$/i.test(token)
			? token.toUpperCase()
			: { error: `${token} isn't a field name: & and up to 10 characters` };
	};
	const text = token.replace(',', '.');
	if (!/^\d*\.?\d+$/.test(text) || Number(text) > max) {
		return { error: `${token || '(empty)'}: a measure from 0 to ${max} (${uom}), or a program field (&FIELD)` };
	};
	return text;
};

/** What's inside a field's or constant's POSITION(...), as written; undefined when it has none. */
export function currentPositionArgs(element: PrtfField | PrtfConstant): string | undefined {
	for (const attribute of element.attributes ?? []) {
		const match = attribute.value.match(/(?:^|\s|(?<=\d))POSITION\(\s*([^)]*?)\s*\)/i);
		if (match) {return match[1];};
	};
	return undefined;
};

/**
 * Asks for a field's or constant's new POSITION(down across) and writes it in its place in the
 * source. It always keeps one: without it, the item would have no place on the page.
 * @param uom - The file's unit of measure (page setup), for the measures' range
 */
export async function editPosition(lineIndex: number, uom: string): Promise<void> {
	const document = ExtensionState.lastPrtfDocument;
	if (!document) {return;};
	const item = ExtensionState.lastPrtfElements.find(el =>
		(el.kind === 'field' || el.kind === 'constant') && el.lineIndex === lineIndex) as PrtfField | PrtfConstant | undefined;
	if (!item) {return;};

	const current = currentPositionArgs(item);
	const unit = uom === '*CM' ? 'centimeters' : 'inches';
	const input = await vscode.window.showInputBox({
		title: 'POSITION — where it prints',
		value: current ?? '',
		prompt: `Down and across, from the page's top left corner, in ${unit} (${uom}): from 0 to ${maxPositionMeasure(uom)}, or a program field (&FIELD) the program sets`,
		validateInput: value => {
			const parsed = parsePositionInput(value, uom);
			return 'error' in parsed ? parsed.error : undefined;
		}
	});
	if (input === undefined) {return;};
	const parsed = parsePositionInput(input, uom);
	if ('error' in parsed) {return;};
	if (current !== undefined && parsed.keyword === `POSITION(${current})`) {return;};

	// Rewritten on its own line: it has to stay within position 80
	const ownLine = (item.attributes ?? []).find(attr => POSITION_PATTERN.test(attr.value))?.lineIndex;
	if (ownLine !== undefined) {
		const rewritten = document.lineAt(ownLine).text.replace(POSITION_PATTERN, ` ${parsed.keyword}`);
		if (rewritten.trimEnd().length > 80) {
			vscode.window.showErrorMessage(`PRTF: ${parsed.keyword} doesn't fit on its line (past position 80). Move the other keywords on that line to a line of their own first.`);
			return;
		};
	};

	const edit = new vscode.WorkspaceEdit();
	applyOrInsertKeyword(document, edit, item, POSITION_PATTERN, parsed.keyword);
	if (!await vscode.workspace.applyEdit(edit)) {
		vscode.window.showErrorMessage('PRTF: could not apply the change — the document may be read-only.');
	};
};
