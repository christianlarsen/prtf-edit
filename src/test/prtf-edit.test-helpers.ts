/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.test-helpers.ts
*/

import { ExtensionState } from '../prtf-edit.states/state';
import { PrtfElement, PrtfField, PrtfConstant, PrtfRecord } from '../prtf-edit.model/prtf-edit.model';

/**
 * A DDS source line from 1-based source positions, as the DDS reference numbers them: 'A' goes in
 * position 6, and each part starts at its own position (e.g. 19 for the name, 39 for the Line,
 * 45 for the keywords).
 */
export function srcLine(parts: Record<number, string>): string {
	const chars = new Array(80).fill(' ');
	chars[5] = 'A';
	for (const [position, text] of Object.entries(parts)) {
		for (let i = 0; i < text.length; i++) {
			chars[Number(position) - 1 + i] = text[i];
		};
	};
	return chars.join('').trimEnd();
};

/** Source lines joined into one document. */
export function source(...lines: string[]): string {
	return lines.join('\n');
};

/** The record named `name`. */
export function recordNamed(elements: PrtfElement[], name: string): PrtfRecord {
	const record = elements.find((e): e is PrtfRecord => e.kind === 'record' && e.name === name);
	if (!record) {
		throw new Error('No record ' + name);
	};
	return record;
};

/** The field named `name`. */
export function fieldNamed(elements: PrtfElement[], name: string): PrtfField {
	const field = elements.find((e): e is PrtfField => e.kind === 'field' && e.name === name);
	if (!field) {
		throw new Error('No field ' + name);
	};
	return field;
};

/** The constants of a record, in source order. */
export function constantsOf(elements: PrtfElement[], recordName: string): PrtfConstant[] {
	return elements.filter((e): e is PrtfConstant => e.kind === 'constant' && e.recordname === recordName);
};

/**
 * Settings (decimal format, date separator, keyword visibility...) are read from the extension's
 * globalState: outside the extension, a stand-in with nothing saved gives their defaults.
 * Returns a function that puts back whatever was there.
 */
export function useDefaultSettings(): () => void {
	const saved = ExtensionState.context;
	ExtensionState.context ??= { globalState: { get: () => undefined, update: async () => undefined } } as any;
	return () => {
		ExtensionState.context = saved;
	};
};
