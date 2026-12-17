/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.edit-codes.ts
*/

import { PrtfField, PrtfAttribute } from '../prtf-edit.model/prtf-edit.model';
import { getDecimalSeparators } from './prtf-edit.decimal-format';
import { getDateSeparator } from './prtf-edit.date-format';

/** The characters a numeric field is edited with: thousands, decimal point, date separator. */
export interface EditSeparators {
	thousands: string;
	decimal: string;
	date: string;
};

/** The separators set in the configuration panel. */
function configuredSeparators(): EditSeparators {
	return { ...getDecimalSeparators(), date: getDateSeparator() };
};

/**
 * Fixed separators, for when only the edited width matters (where "+n" puts what follows): every
 * separator is one character, whichever is configured — and the parser can't read the settings.
 */
export const WIDTH_ONLY_SEPARATORS: EditSeparators = { thousands: ',', decimal: '.', date: '/' };

/**
 * How many positions a field prints in: its edited width when it has EDTCDE/EDTWRD (thousands
 * separators, decimal point, sign, currency symbol...), else its own length. What follows it with
 * "+n" starts that many positions after it — as STRRLU and the compiler place it.
 * @param attributes - The field's own attributes. Editing keywords can't be conditioned on
 *   indicators, so all of them count.
 */
export function fieldPrintedWidth(field: Pick<PrtfField, 'length' | 'decimals'>, attributes: PrtfAttribute[] | undefined): number {
	const edited = editedNumericPlaceholder(field, attributes ?? [], WIDTH_ONLY_SEPARATORS);
	return edited ? edited.length : (field.length ?? 0);
};

/**
 * Width/shape effect of the IBM i-supplied numeric edit codes (1-4, A-D, J-Q — see "IBM i edit
 * codes in printer files" in the DDS reference) needed to approximate a field's *edited* printed
 * form: whether digit groups get comma separators, and whether/how a sign prints. Decimal point
 * placement and comma grouping don't vary among these standard codes for a non-zero value — only
 * whether they show at all, and how a negative sign is shown, do.
 */
export interface EditCodeInfo {
	commas: boolean;
	sign: 'none' | 'suffixMinus' | 'suffixCr' | 'prefixMinus';
};

export const EDIT_CODES: Record<string, EditCodeInfo> = {
	'1': { commas: true, sign: 'none' }, '2': { commas: true, sign: 'none' },
	'3': { commas: false, sign: 'none' }, '4': { commas: false, sign: 'none' },
	'A': { commas: true, sign: 'suffixCr' }, 'B': { commas: true, sign: 'suffixCr' },
	'C': { commas: false, sign: 'suffixCr' }, 'D': { commas: false, sign: 'suffixCr' },
	'J': { commas: true, sign: 'suffixMinus' }, 'K': { commas: true, sign: 'suffixMinus' },
	'L': { commas: false, sign: 'suffixMinus' }, 'M': { commas: false, sign: 'suffixMinus' },
	'N': { commas: true, sign: 'prefixMinus' }, 'O': { commas: true, sign: 'prefixMinus' },
	'P': { commas: false, sign: 'prefixMinus' }, 'Q': { commas: false, sign: 'prefixMinus' },
};

/** Groups a run of `digitCount` 9s with `thousandsSeparator` every 3 digits from the right (e.g.
 * 7, ',' -> "9,999,999") — the configured decimal format's own thousands separator (see
 * prtf-edit.utils/prtf-edit.decimal-format.ts), not always a comma. */
export function groupDigits(digitCount: number, thousandsSeparator: string): string {
	if (digitCount <= 0) {return '';};
	const firstGroupLen = ((digitCount - 1) % 3) + 1;
	const groups = ['9'.repeat(firstGroupLen)];
	for (let remaining = digitCount - firstGroupLen; remaining > 0; remaining -= 3) {
		groups.push('999');
	};
	return groups.join(thousandsSeparator);
};

/**
 * Parses EDTCDE(edit-code [* | floating-currency-symbol]) — the edit code itself, and its
 * optional second parameter, which is either '*' (asterisk-fill — doesn't affect width) or a
 * literal currency symbol (does). Recognizes W and Y (the date-editing codes — see
 * dateEditCodePlaceholder below) alongside the 16 standard codes in EDIT_CODES; a currency/
 * asterisk-fill second parameter makes no real DDS sense on either and is simply ignored by
 * whichever caller reads `code` back out.
 */
export function parseEdtcde(attributes: PrtfAttribute[] | undefined): { code: string; currency?: string } | undefined {
	for (const attr of attributes ?? []) {
		const match = attr.value.match(/EDTCDE\(\s*([1-4A-DJ-QWY])\s*(?:(\*)|([^\s)]+))?\s*\)/i);
		if (match) {return { code: match[1].toUpperCase(), currency: match[3] };};
	};
	return undefined;
};

/**
 * IBM i's own length-keyed digit/separator shape for EDTCDE(W) (date fields 5-8 digits long) and
 * EDTCDE(Y) (3-8 digits) — see "IBM i edit codes in printer files" in the DDS reference. 'n' marks
 * a digit position; '/' marks where the date separator goes (see dateEditCodePlaceholder).
 */
const DATE_EDIT_CODE_PATTERNS: Record<'W' | 'Y', Record<number, string>> = {
	W: { 5: 'nn/nnn', 6: 'nnnn/nn', 7: 'nnnn/nnn', 8: 'nnnn/nn/nn' },
	Y: { 3: 'nn/n', 4: 'nn/nn', 5: 'nn/nn/n', 6: 'nn/nn/nn', 7: 'nnn/nn/nn', 8: 'nn/nn/nnnn' }
};

/**
 * Approximates an EDTCDE(W)/EDTCDE(Y)-edited field's worst-case printed form, per
 * DATE_EDIT_CODE_PATTERNS: every 'n' filled with '9' (the same "every digit significant"
 * convention every other edit-code mask here uses — real run-time output only ever suppresses
 * leading zeros from this, never grows past it), every '/' replaced with the configured date
 * separator (see prtf-edit.utils/prtf-edit.date-format.ts — real DDS only actually varies this
 * from a literal '/' when the field also carries the DATE keyword, driven by the DATSEP job
 * attribute at print time; this preview applies the same configured separator either way, since
 * there's no DATFMT/DATSEP tracked here to tell the two cases apart). Undefined when the field's
 * length falls outside the range either code actually supports — falls back to the plain
 * placeholder, same as an unresolvable user-defined (5-9) code.
 */
function dateEditCodePlaceholder(code: 'W' | 'Y', length: number, dateSeparator: string): string | undefined {
	const pattern = DATE_EDIT_CODE_PATTERNS[code][length];
	if (!pattern) {return undefined;};
	return pattern.replace(/n/g, '9').replace(/\//g, dateSeparator);
};

/** Parses EDTWRD('...') — the raw edit-word literal, with a doubled quote ('') unescaped to one
 * literal quote, same convention as TEXT(). DDS doesn't allow EDTWRD and EDTCDE on the same field,
 * so editedNumericPlaceholder checks this one first; whichever is actually coded is the only one
 * that ever matches. */
export function parseEdtwrd(attributes: PrtfAttribute[] | undefined): string | undefined {
	for (const attr of attributes ?? []) {
		const match = attr.value.match(/\bEDTWRD\(\s*'((?:[^']|'')*)'\s*\)/i);
		if (match) {return match[1].replace(/''/g, "'");};
	};
	return undefined;
};

/**
 * Approximates an EDTWRD-edited field's worst-case printed form: every blank in the edit word is
 * a digit position — filled with '9', the same "every digit significant" convention
 * editedNumericPlaceholder uses for EDTCDE below — and every other character (a literal separator
 * like '-'/'/', a currency symbol, ...) prints verbatim, at its own fixed spot. An '&' splits the
 * word into its positive/zero part and its negative part (see "Edit word" in the DDS reference);
 * only the part before it is used, since there's no real value here to decide which part would
 * actually print.
 */
function edtwrdPlaceholder(rawWord: string): string {
	return rawWord.split('&')[0].replace(/ /g, '9');
};

/**
 * Approximates a numeric field's *edited* printed form at its worst case (every digit
 * significant, and negative — so any sign the edit code would show is included) — the same
 * "fill with 9s at the edited width" convention RLU's own design view uses, rather than the raw
 * O/6 placeholder. Real width can only be smaller than this at run time (zero-suppression,
 * positive values), never larger, so this is the right shape to check for overlap against.
 * Returns undefined when there's neither EDTWRD nor EDTCDE, or EDTCDE names a user-defined code
 * (5-9) whose editing comes from a CRTEDTD object we have no way to resolve here — those fall back
 * to the plain placeholder.
 * Also reused by fill-constant.ts, unconditionally on the field's own attributes (not gated by any
 * live indicator-simulation state — a "reference width" lookup sizes for the widest an
 * edited field could ever print, the same conservative reasoning as everywhere else this function
 * is used).
 * @param activeAttributes - The field's own attributes, already filtered down to whichever are
 *   currently indicator-active (see isItemDisplayed) — so a conditionally-applied EDTWRD/EDTCDE is
 *   only honored when its own condition is currently met.
 * @param separators - The characters to edit with; the configured ones when left out. Each is one
 *   character whichever is chosen, so the width never depends on them.
 */
export function editedNumericPlaceholder(
	field: Pick<PrtfField, 'length' | 'decimals'>,
	activeAttributes: PrtfAttribute[],
	separators: EditSeparators = configuredSeparators()
): string | undefined {
	const edtwrd = parseEdtwrd(activeAttributes);
	if (edtwrd !== undefined) {return edtwrdPlaceholder(edtwrd);};

	const edtcde = parseEdtcde(activeAttributes);
	if (!edtcde) {return undefined;};

	if (edtcde.code === 'W' || edtcde.code === 'Y') {
		return dateEditCodePlaceholder(edtcde.code, field.length ?? 0, separators.date);
	};

	const info = EDIT_CODES[edtcde.code];
	if (!info) {return undefined;};

	const length = field.length ?? 0;
	const decimals = field.decimals ?? 0;
	const integerDigits = Math.max(length - decimals, 0);

	const { thousands, decimal } = separators;
	const integerPart = info.commas ? groupDigits(integerDigits, thousands) : '9'.repeat(integerDigits);
	const decimalPart = decimals > 0 ? decimal + '9'.repeat(decimals) : '';
	const currencyPart = edtcde.currency ?? '';
	const prefixSign = info.sign === 'prefixMinus' ? '-' : '';
	const suffixSign = info.sign === 'suffixCr' ? 'CR' : info.sign === 'suffixMinus' ? '-' : '';

	return `${prefixSign}${currencyPart}${integerPart}${decimalPart}${suffixSign}`;
};

/**
 * PAGNBR's own edited-width placeholder, mirroring editedNumericPlaceholder's "fill with 9s at the
 * edited width" approach for a field — but against a fixed 4-digit unsigned counter (the '9999'
 * baseline systemKeywordPlaceholder already uses for a plain PAGNBR) rather than a field's own
 * length/decimals, since a page number carries neither. Sign display (CR/-/leading-minus) is
 * skipped regardless of which edit code is chosen — a page number is never negative, so it doesn't
 * apply here the way it does for a genuinely signed numeric field. Returns undefined when there's
 * no EDTCDE on this constant, or it's a user-defined code (5-9) this extension can't resolve (same
 * scope boundary as editedNumericPlaceholder).
 */
export function editedPagnbrPlaceholder(activeAttributes: PrtfAttribute[], separators: EditSeparators = configuredSeparators()): string | undefined {
	const edtcde = parseEdtcde(activeAttributes);
	if (!edtcde) {return undefined;};
	const info = EDIT_CODES[edtcde.code];
	if (!info) {return undefined;};
	const currencyPart = edtcde.currency ?? '';
	return `${currencyPart}${info.commas ? groupDigits(4, separators.thousands) : '9'.repeat(4)}`;
};

/**
 * How many positions a bare PAGNBR constant prints in when it has EDTCDE (a thousands separator
 * makes it 5); undefined when it has none, so the plain placeholder's width counts.
 * @param attributes - The constant's own attributes, PAGNBR itself included
 */
export function pagnbrPrintedWidth(attributes: PrtfAttribute[]): number | undefined {
	const isPagnbr = attributes.some(a => /^PAGNBR\b/i.test(a.value.trim()));
	return isPagnbr ? editedPagnbrPlaceholder(attributes, WIDTH_ONLY_SEPARATORS)?.length : undefined;
};
