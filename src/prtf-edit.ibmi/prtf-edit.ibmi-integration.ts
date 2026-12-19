/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.ibmi-integration.ts
*/

import * as vscode from 'vscode';
import { DecimalFormat } from '../prtf-edit.utils/prtf-edit.decimal-format';
import { DateSeparatorFormat } from '../prtf-edit.utils/prtf-edit.date-format';
import { PrtfElement, PrtfField, PrtfFile, PrtfAttribute } from '../prtf-edit.model/prtf-edit.model';
import { ResolvedRefInfo, applyRefOverrides } from '../prtf-edit.utils/prtf-edit.referenced-definition';

/**
 * Isolated from the rest of the extension on purpose: this is the only file that knows about the
 * Code for i extension's API, which its own docs say may change between releases. Not a hard
 * dependency — `getIBMiConnection` returns undefined rather than throwing when that extension
 * isn't installed or has no active connection, so callers decide how to surface that.
 *
 * Deliberately NOT typed against `@halcyontech/vscode-ibmi-types`: importing its `IBMi`/
 * `CodeForIBMi` types pulls in transitive type dependencies (`@ibm/mapepire-js`, `node-ssh`,
 * `ssh2`) that aren't installed and aren't declared by that package either, which breaks `tsc` for
 * anything that just wants types. Instead, a minimal structural interface covers only what's
 * actually called here.
 */

const CODE_FOR_IBMI_EXTENSION_ID = 'halcyontechltd.code-for-ibmi';

/** The slice of Code for i's `IBMi` connection this module actually calls. */
interface MinimalIBMiConnection {
	runSQL(statements: string | string[], options?: { bindings?: (string | number | null)[] }): Promise<Record<string, string | number | null>[]>;
	/** The connection's own settings — only its current library and library list are read here. */
	getConfig?(): { currentLibrary?: string; libraryList?: string[] } | undefined;
	/** The host and the connection's name, to tell one system's members from another's. */
	currentHost?: string;
	currentConnectionName?: string;
};

/** The slice of Code for i's exported API this module actually calls. */
interface MinimalCodeForIBMi {
	instance: {
		getConnection(): MinimalIBMiConnection | undefined;
	};
};

/**
 * Gets the active IBM i connection from the Code for i extension, if installed and connected.
 * Returns undefined rather than throwing: callers decide how to surface "no connection" to the user.
 */
export function getIBMiConnection(): MinimalIBMiConnection | undefined {
	const codeForIBMi = vscode.extensions.getExtension<MinimalCodeForIBMi>(CODE_FOR_IBMI_EXTENSION_ID);
	return codeForIBMi?.exports?.instance?.getConnection();
};

/** The connected system's host (or the connection's name), if there's a connection. */
export function getIBMiSystemName(): string | undefined {
	const connection = getIBMiConnection();
	return connection?.currentHost || connection?.currentConnectionName || undefined;
};

// ---- Referenced fields (R in position 29, REFFLD/REF) ----

/** The file (and optional library and record format) named by a REF() keyword. */
export interface RefKeywordTarget {
	file: string;
	library?: string;
	recordFormat?: string;
};

/**
 * Parses a REF() keyword's value, per the DDS reference: REF([library-name/]database-file-name
 * [record-format-name]). The record format is optional and only says which of the file's formats
 * to take field definitions from.
 * @param value - The keyword as coded, e.g. "REF(*LIBL/CUSTREF)" or "REF(LIB/FILE1 RECORD2)"
 */
export function parseRefKeyword(value: string): RefKeywordTarget | undefined {
	// Anywhere on the keyword line, which can hold other keywords too — but not REFFLD()
	const match = value.match(/(?:^|\s)REF\(\s*([^\s)]+)(?:\s+([^\s)]+))?\s*\)/i);
	if (!match) {
		return undefined;
	};

	const [, qualifiedFile, recordFormat] = match;
	const [library, file] = qualifiedFile.includes('/') ? qualifiedFile.split('/') : [undefined, qualifiedFile];
	return { file, library, recordFormat };
};

/**
 * The file named by the file-level REF() keyword — where a referenced field's definition comes
 * from when its own REFFLD() doesn't name a file (or there's no REFFLD at all).
 * @param attributes - The file's own DDS attributes
 */
function findRefKeyword(attributes: PrtfAttribute[] | undefined): RefKeywordTarget | undefined {
	return attributes?.map(a => parseRefKeyword(a.value)).find(target => target);
};

/**
 * The libraries to look for a referenced file in, in search order, for the library it was qualified
 * with in REFFLD()/REF():
 * - A real library name: just that one.
 * - None, or *LIBL (the same thing — DDS reference, REF keyword): the current library, then the
 *   user portion of the library list, both as configured for the active Code for i connection —
 *   the same order they take in the job's real *LIBL. The system portion (QSYS, QSYS2, ...) isn't
 *   included, since it doesn't hold application files.
 * - *CURLIB: just the connection's current library.
 * An empty result means no library could be determined (e.g. an empty library list), and the
 * caller searches every library instead.
 * @param connection - The active Code for i connection
 * @param library - The library qualifier as coded in the source, if any
 */
function resolveSearchLibraries(connection: MinimalIBMiConnection, library: string | undefined): string[] {
	const qualifier = library?.trim().toUpperCase();
	if (qualifier && !qualifier.startsWith('*')) {
		return [qualifier];
	};

	const config = connection.getConfig?.();
	// Code for i uses *CRTDFT (or an empty value) for "no current library".
	const isRealLibrary = (name: string | undefined): name is string => Boolean(name) && !name!.startsWith('*');
	const currentLibrary = config?.currentLibrary?.trim().toUpperCase();
	const current = isRealLibrary(currentLibrary) ? [currentLibrary] : [];

	if (qualifier === '*CURLIB') {
		return current;
	};

	const userLibraries = (config?.libraryList ?? []).map(name => name.trim().toUpperCase()).filter(isRealLibrary);
	return [...new Set([...current, ...userLibraries])];
};

/**
 * QSYS2.SYSCOLUMNS DATA_TYPE to the data type the field takes in a printer file. Printer files have
 * no packed or binary fields: a numeric field referring to one prints zoned (S), with the same
 * digits and decimal positions.
 */
const SQL_TYPE_TO_DDS: Record<string, string> = {
	CHARACTER: 'A',
	CHAR: 'A',
	VARCHAR: 'A',
	GRAPHIC: 'G',
	VARGRAPHIC: 'G',
	DECIMAL: 'S',
	NUMERIC: 'S',
	ZONED: 'S',
	SMALLINT: 'S',
	INTEGER: 'S',
	BIGINT: 'S',
	FLOAT: 'F',
	REAL: 'F',
	DOUBLE: 'F',
	DATE: 'L',
	TIME: 'T',
	TIMESTAMP: 'Z'
};

/**
 * Maps a QSYS2.SYSCOLUMNS row to the type/length/decimals of a printer file field.
 * @param dataType - QSYS2.SYSCOLUMNS.DATA_TYPE
 * @param length - QSYS2.SYSCOLUMNS.LENGTH
 * @param scale - QSYS2.SYSCOLUMNS.NUMERIC_SCALE
 */
export function mapSqlTypeToDds(dataType: string, length: number, scale: number): ResolvedRefInfo {
	const type = SQL_TYPE_TO_DDS[dataType.toUpperCase()] ?? 'A';
	return { type, length, decimals: scale || 0 };
};

/** Per-document cache of resolved referenced fields: uri -> "record.field" -> resolved info. */
const resolvedRefCache: Map<string, Map<string, ResolvedRefInfo>> = new Map();

/** Builds the cache key for a field within a document. */
function fieldCacheKey(recordName: string, fieldName: string): string {
	return `${recordName}.${fieldName}`;
};

/**
 * A previously-resolved referenced field's definition, if any, for the given document — with the
 * field's own overrides applied when given. The cache holds the referenced field's definition as
 * resolved, so editing an override in the source never needs resolving again.
 * @param overrides - The referencing field's overrides (length/decimals/type), if any
 */
export function getResolvedRef(documentUri: string, recordName: string, fieldName: string, overrides?: PrtfField['refOverrides']): ResolvedRefInfo | undefined {
	const base = resolvedRefCache.get(documentUri)?.get(fieldCacheKey(recordName, fieldName));
	return base ? applyRefOverrides(base, overrides) : undefined;
};

function setResolvedRef(documentUri: string, recordName: string, fieldName: string, info: ResolvedRefInfo): void {
	if (!resolvedRefCache.has(documentUri)) {
		resolvedRefCache.set(documentUri, new Map());
	};
	resolvedRefCache.get(documentUri)!.set(fieldCacheKey(recordName, fieldName), info);
};

/** Clears every resolved referenced field cached for a document (e.g. when it's closed). */
export function clearResolvedRef(documentUri: string): void {
	resolvedRefCache.delete(documentUri);
};

/** Every referenced field in the document whose type/length/decimals are still unknown. */
export function getPendingReferencedFields(elements: PrtfElement[]): PrtfField[] {
	return elements.filter((e): e is PrtfField => e.kind === 'field' && e.reference === 'pending');
};

/**
 * Resolves a referenced field's real type/length/decimals — against a field earlier in the same
 * source (*SRC), or against the connected IBM i's database — caching the result for the document.
 * Throws a descriptive error (no connection, field not found, ...) rather than returning a
 * sentinel: callers show it to the user.
 * @param documentUri - The DDS document's URI (as a string), used as the cache key
 * @param field - The referenced field to resolve
 * @param elements - The whole parsed document, for *SRC and the file-level REF()
 */
export async function resolveReferencedField(documentUri: string, field: PrtfField, elements: PrtfElement[]): Promise<ResolvedRefInfo> {
	const target = field.refTarget ?? { fieldName: field.name };
	const fileAttributes = elements.find((e): e is PrtfFile => e.kind === 'file')?.attributes;
	const fileRef = target.file
		? { file: target.file, library: target.library }
		: findRefKeyword(fileAttributes);

	// REFFLD(field *SRC) — or no file in REFFLD() and no REF() either, where *SRC is DDS's own
	// default — references a field earlier in this same source: no IBM i connection needed.
	if (!fileRef || fileRef.file.toUpperCase() === '*SRC') {
		const resolved = resolveFromSource(field, target.fieldName, target.recordFormat, elements);
		setResolvedRef(documentUri, field.recordname, field.name, resolved);
		return resolved;
	};

	const connection = getIBMiConnection();
	if (!connection) {
		throw new Error('No active IBM i connection. Connect via the Code for i extension first.');
	};

	// REFFLD()/REF() names are always DDS-style short "system" names (max 10 chars) — for a native
	// physical/logical file these match the SQL long name, but for an SQL-created table they can
	// differ (e.g. long name CUSTOMER_MASTER, system name CUSTMAST). Filtering on QSYS2.SYSCOLUMNS'
	// own SYSTEM_* columns instead of its long-name ones handles both.
	const searchLibraries = resolveSearchLibraries(connection, fileRef.library);

	const bindings: string[] = [fileRef.file.toUpperCase(), target.fieldName.toUpperCase()];
	let sql = `SELECT SYSTEM_TABLE_SCHEMA, DATA_TYPE, LENGTH, NUMERIC_SCALE FROM QSYS2.SYSCOLUMNS WHERE SYSTEM_TABLE_NAME = ? AND SYSTEM_COLUMN_NAME = ?`;
	if (searchLibraries.length > 0) {
		sql += ` AND SYSTEM_TABLE_SCHEMA IN (${searchLibraries.map(() => '?').join(', ')})`;
		bindings.push(...searchLibraries);
	};

	// The file may exist in more than one of the libraries searched — like the library list itself,
	// the first library (in search order) that has it wins.
	const rows = await connection.runSQL(sql, { bindings });
	const libraryOrder = (row: Record<string, string | number | null>) =>
		searchLibraries.indexOf(String(row.SYSTEM_TABLE_SCHEMA ?? '').trim().toUpperCase());
	const row = [...rows].sort((a, b) => libraryOrder(a) - libraryOrder(b))[0];
	if (!row) {
		const where = searchLibraries.length === 1 ? `${searchLibraries[0]}/${fileRef.file}`
			: searchLibraries.length > 1 ? `${fileRef.file} (library list: ${searchLibraries.join(', ')})`
			: fileRef.file;
		throw new Error(`Field '${target.fieldName}' not found in ${where}.`);
	};

	const resolved = mapSqlTypeToDds(String(row.DATA_TYPE), Number(row.LENGTH), Number(row.NUMERIC_SCALE ?? 0));
	setResolvedRef(documentUri, field.recordname, field.name, resolved);
	return resolved;
};

/**
 * Resolves a referenced field against a field defined earlier in the same DDS source (*SRC), per
 * the DDS reference: the referenced field must precede the referencing one. Looks in the given
 * record format when REFFLD() names one; otherwise in the field's own record first, then in the
 * records before it — the nearest preceding definition wins.
 * @param field - The referencing field
 * @param fieldName - The referenced field's name
 * @param recordFormat - The record format REFFLD() qualified the name with, if any
 * @param elements - The whole parsed document
 */
export function resolveFromSource(field: PrtfField, fieldName: string, recordFormat: string | undefined, elements: PrtfElement[]): ResolvedRefInfo {
	const name = fieldName.toUpperCase();
	const candidates = elements
		.filter((e): e is PrtfField => e.kind === 'field'
			&& e.name.toUpperCase() === name
			&& e.lineIndex < field.lineIndex
			&& (!recordFormat || e.recordname.toUpperCase() === recordFormat.toUpperCase()))
		.sort((a, b) => {
			const sameRecord = Number(b.recordname === field.recordname) - Number(a.recordname === field.recordname);
			return sameRecord !== 0 ? sameRecord : b.lineIndex - a.lineIndex;
		});

	const source = candidates[0];
	if (!source) {
		const where = recordFormat ? `record ${recordFormat}` : 'this source';
		throw new Error(`Field '${fieldName}' referenced by '${field.name}' not found before it in ${where} (no file in REFFLD() and no REF() keyword, so it's looked up in this same source).`);
	};

	if (source.reference === 'pending') {
		throw new Error(`Field '${fieldName}' referenced by '${field.name}' is itself a referenced field not resolved yet. Resolve it first.`);
	};

	// A blank data type is zoned decimal when decimal positions are given, character otherwise.
	const ownType = (source.type ?? '').trim();
	const type = ownType || ((source.decimals ?? 0) > 0 ? 'S' : 'A');
	return { type, length: source.length ?? 0, decimals: source.decimals ?? 0 };
};

/**
 * Maps the IBM i QDECFMT system value's raw character to the extension's DecimalFormat: '0' (the
 * default) uses a period decimal point and comma thousands separator; '1' and 'J' both use a
 * comma decimal point and period thousands separator — 'J' only differs from '1' in its
 * zero-suppression style for a zero-balance value, which this placeholder-based preview doesn't
 * simulate, so both map to 'European' here.
 */
const QDECFMT_TO_DECIMAL_FORMAT: Record<string, DecimalFormat> = {
	'0': 'US',
	'1': 'European',
	J: 'European'
};

/**
 * Reads the connected IBM i's QDECFMT system value and maps it to the extension's decimal format.
 * Throws (no connection, unrecognized value) rather than returning a sentinel — callers show it to
 * the user.
 */
export async function resolveDecimalFormatFromSystem(): Promise<DecimalFormat> {
	const connection = getIBMiConnection();
	if (!connection) {
		throw new Error('No active IBM i connection. Connect via the Code for i extension first.');
	};

	const rows = await connection.runSQL(
		`SELECT CURRENT_CHARACTER_VALUE FROM QSYS2.SYSTEM_VALUE_INFO WHERE SYSTEM_VALUE_NAME = 'QDECFMT'`
	);
	const raw = String(rows[0]?.CURRENT_CHARACTER_VALUE ?? '').trim().toUpperCase();
	const mapped = QDECFMT_TO_DECIMAL_FORMAT[raw];
	if (!mapped) {
		throw new Error(`Unrecognized QDECFMT value '${raw}' on the connected IBM i.`);
	};
	return mapped;
};

/**
 * Maps the IBM i QDATSEP system value's raw character to the extension's DateSeparatorFormat: '/'
 * (the default) and '-' (common in European locales). QDATSEP also allows '.' and ',', which
 * aren't mapped since neither format is exposed in the Configuration panel.
 */
const QDATSEP_TO_DATE_SEPARATOR_FORMAT: Record<string, DateSeparatorFormat> = {
	'/': 'US',
	'-': 'European'
};

/**
 * Reads the connected IBM i's QDATSEP system value and maps it to the extension's date separator
 * format. Throws (no connection, unrecognized value) rather than returning a sentinel — callers
 * show it to the user.
 */
export async function resolveDateSeparatorFormatFromSystem(): Promise<DateSeparatorFormat> {
	const connection = getIBMiConnection();
	if (!connection) {
		throw new Error('No active IBM i connection. Connect via the Code for i extension first.');
	};

	const rows = await connection.runSQL(
		`SELECT CURRENT_CHARACTER_VALUE FROM QSYS2.SYSTEM_VALUE_INFO WHERE SYSTEM_VALUE_NAME = 'QDATSEP'`
	);
	const raw = String(rows[0]?.CURRENT_CHARACTER_VALUE ?? '').trim();
	const mapped = QDATSEP_TO_DATE_SEPARATOR_FORMAT[raw];
	if (!mapped) {
		throw new Error(`Unrecognized QDATSEP value '${raw}' on the connected IBM i.`);
	};
	return mapped;
};

// ---- Page setup of a printer file already created ----

/** The page attributes DSPFD gives for a printer file (outfile model QSYS/QAFDPRT). */
export interface PrinterFileAttributes {
	library: string;
	/** Page length and width as rows and columns (PRFSZL/PRFSZW), -1 when only in PRPGLN/PRPGWD */
	lengthRows: number;
	widthCols: number;
	/** Page length and width as CRTPRTF was given them: lines/positions, or inches/cm with *UOM */
	pageLength: number;
	pageWidth: number;
	lpi: number;
	cpi: number;
	overflow: number;
	/** PRFMM: R = *ROWCOL, U = *UOM */
	measurement: string;
	/** PRUNIT: I = *INCH, C = *CM */
	unit: string;
	/** PRDEVT in hex: 00 = *SCS, 01 = *IPDS, 02 = *AFPDS, 03 = *LINE, 04 = *AFPDSLINE, 05 = *USERASCII */
	devtypeHex: string;
};

/**
 * Reads the page attributes of the printer file `file`, looking for it first in `preferredLibrary`
 * (the library of the source member, when there is one) and then in the connection's library
 * list. Uses DSPFD to an outfile in QTEMP, in the same SQL job as the SELECT that reads it, so
 * nothing is left in any library. Undefined when no printer file of that name is found.
 */
export async function readPrinterFileAttributes(file: string, preferredLibrary: string | undefined): Promise<PrinterFileAttributes | undefined> {
	const connection = getIBMiConnection();
	if (!connection) {
		throw new Error('No active IBM i connection. Connect via the Code for i extension first.');
	};
	const name = file.trim().toUpperCase();
	if (!/^[A-Z$#@][A-Z0-9$#@_.]{0,9}$/.test(name)) {
		throw new Error(`'${file}' isn't a valid IBM i object name.`);
	};
	const preferred = preferredLibrary?.trim().toUpperCase();
	const libraries = [...new Set([...(preferred && !preferred.startsWith('*') ? [preferred] : []), ...resolveSearchLibraries(connection, undefined)])];

	for (const library of libraries) {
		if (!/^[A-Z$#@][A-Z0-9$#@_.]{0,9}$/.test(library)) {continue;};
		let rows: Record<string, string | number | null>[];
		try {
			rows = await connection.runSQL([
				`CALL QSYS2.QCMDEXC('DSPFD FILE(${library}/${name}) TYPE(*ATR) OUTPUT(*OUTFILE) FILEATR(*PRTF) OUTFILE(QTEMP/PRTFEDTATR)')`,
				'SELECT PRLIB, PRFSZL, PRFSZW, PRPGLN, PRPGWD, PRLPI, PRCPI, PROVRF, PRFMM, PRUNIT, HEX(PRDEVT) AS DEVT FROM QTEMP.PRTFEDTATR'
			]);
		} catch {
			// Not in this library (or not a printer file): try the next one
			continue;
		};
		const row = rows[0];
		if (!row) {continue;};
		return {
			library: String(row.PRLIB ?? library).trim(),
			lengthRows: Number(row.PRFSZL),
			widthCols: Number(row.PRFSZW),
			pageLength: Number(row.PRPGLN),
			pageWidth: Number(row.PRPGWD),
			lpi: Number(row.PRLPI),
			cpi: Number(row.PRCPI),
			overflow: Number(row.PROVRF),
			measurement: String(row.PRFMM ?? '').trim().toUpperCase(),
			unit: String(row.PRUNIT ?? '').trim().toUpperCase(),
			devtypeHex: String(row.DEVT ?? '').trim().toUpperCase()
		};
	};
	return undefined;
};
