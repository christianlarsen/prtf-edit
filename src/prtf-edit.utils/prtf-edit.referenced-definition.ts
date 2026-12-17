/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.referenced-definition.ts
*/

import { RefOverrides } from '../prtf-edit.model/prtf-edit.model';

/** A referenced field's type, length and decimal positions. */
export interface ResolvedRefInfo {
	type: string;
	length: number;
	decimals: number;
};

/** Data types (position 35) of a field with no decimal positions. */
const TYPES_WITHOUT_DECIMALS = new Set(['A', 'O', 'J', 'E', 'G', 'L', 'T', 'Z']);

/** Data types that make a field character: the referenced decimal positions aren't copied then. */
const CHARACTER_TYPES = new Set(['A', 'O', 'J', 'E', 'G']);

/**
 * Reads a referenced field's own length (positions 30-34), data type (35) and decimal positions
 * (36-37) columns: a plain number replaces the referenced field's value, +n/-n changes it by n,
 * and blank keeps it.
 * @param trimmedLine - The field's source line, from position 6 on
 * @returns The overrides, or undefined when every column is blank
 */
export function parseRefOverrides(trimmedLine: string): RefOverrides | undefined {
	const readSpec = (raw: string): { value?: number; delta?: number } => {
		const spec = raw.trim();
		if (/^[+-]\d+$/.test(spec)) {
			return { delta: Number(spec) };
		};
		if (/^\d+$/.test(spec)) {
			return { value: Number(spec) };
		};
		return {};
	};

	const length = readSpec(trimmedLine.substring(24, 29));
	const decimals = readSpec(trimmedLine.substring(30, 32));
	const type = (trimmedLine[29] ?? ' ').trim().toUpperCase();

	const overrides: RefOverrides = {};
	if (length.value !== undefined) {overrides.length = length.value;};
	if (length.delta !== undefined) {overrides.lengthDelta = length.delta;};
	if (decimals.value !== undefined) {overrides.decimals = decimals.value;};
	if (decimals.delta !== undefined) {overrides.decimalsDelta = decimals.delta;};
	if (type) {overrides.type = type;};
	return Object.keys(overrides).length > 0 ? overrides : undefined;
};

/**
 * Whether a referenced field is fully defined in the source, so the database field it refers to
 * changes nothing on the page: its length (a plain number, not a +n/-n change), its data type and,
 * for a type with decimal positions, its decimal positions.
 * @param overrides - The field's overrides of the referenced field
 */
export function isDefinedInSource(overrides: RefOverrides | undefined): boolean {
	const type = overrides?.type;
	if (overrides?.length === undefined || !type) {
		return false;
	};
	return TYPES_WITHOUT_DECIMALS.has(type) || overrides.decimals !== undefined;
};

/** Whether the referenced field's own length column holds a plain number (its printed length). */
export function hasCodedLength(overrides: RefOverrides | undefined): boolean {
	return overrides?.length !== undefined;
};

/**
 * Applies a referenced field's own overrides to the definition of the field it refers to, per the
 * DDS reference: a new length/decimals value replaces it, +n/-n changes it, a data type in position
 * 35 replaces it — and changing it to a character type drops the decimal positions.
 * @param base - The referenced field's definition, as resolved
 * @param overrides - The referencing field's overrides, if any
 */
export function applyRefOverrides(base: ResolvedRefInfo, overrides: RefOverrides | undefined): ResolvedRefInfo {
	if (!overrides) {
		return base;
	};

	const type = overrides.type ?? base.type;
	const length = overrides.length ?? base.length + (overrides.lengthDelta ?? 0);
	const decimals = overrides.decimals
		?? (overrides.decimalsDelta !== undefined ? base.decimals + overrides.decimalsDelta
			: overrides.type && CHARACTER_TYPES.has(overrides.type) ? 0 : base.decimals);
	return { type, length, decimals };
};
