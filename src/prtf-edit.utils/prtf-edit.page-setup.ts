/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.page-setup.ts
*/

import * as vscode from 'vscode';
import { ExtensionState } from '../prtf-edit.states/state';
import { getIBMiSystemName, PrinterFileAttributes } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';

/**
 * The page a printer file prints on: what CRTPRTF/CHGPRTF set on the *FILE object (DEVTYPE,
 * PAGESIZE, OVRFLW, LPI, CPI), not something the DDS source holds. Kept per source in the
 * extension's own global storage, so the source itself is never changed.
 */
export interface PageSetup {
	devtype: string;
	/** Page length, in lines */
	rows: number;
	/** Page width, in print positions */
	cols: number;
	/** The overflow line (OVRFLW) */
	overflow: number;
	lpi: number;
	cpi: number;
	/** UOM: the unit the AFPDS keywords (BOX, LINE, POSITION...) measure in, *INCH or *CM */
	uom: string;
};

/** DEVTYPE values of CRTPRTF. */
export const DEVICE_TYPES = ['*SCS', '*IPDS', '*AFPDS', '*AFPDSLINE', '*LINE', '*USERASCII'];
/** UOM values of CRTPRTF. */
export const UOM_VALUES = ['*INCH', '*CM'];
/** LPI values of CRTPRTF. */
export const LPI_VALUES = [3, 4, 6, 7.5, 8, 9, 12];
/** CPI values of CRTPRTF. */
export const CPI_VALUES = [5, 10, 12, 13.3, 15, 16.7, 18, 20];

export const DEFAULT_DEVTYPE = '*SCS';
export const DEFAULT_LPI = 6;
export const DEFAULT_CPI = 10;
export const DEFAULT_UOM = '*INCH';
/** The preview's limit for the page length and width. */
export const MAX_PAGE_SIZE = 255;

const STORAGE_KEY = 'prtf-edit.pageSetups';

type StoredPageSetups = { [sourceKey: string]: PageSetup };

/**
 * The key a source's page setup is kept under: its path for a local file; for an IBM i member or
 * stream file, the system it's on plus its path (members uppercased, since IBM i names aren't
 * case sensitive); anything else, its URI.
 */
export function pageSetupSourceKey(uri: vscode.Uri): string {
	if (uri.scheme === 'file') {
		return `file:${uri.fsPath}`;
	};
	if (uri.scheme === 'member' || uri.scheme === 'streamfile') {
		const system = (getIBMiSystemName() ?? '?').toUpperCase();
		const path = uri.scheme === 'member' ? uri.path.toUpperCase() : uri.path;
		return `${uri.scheme}://${system}${path}`;
	};
	return uri.with({ query: '', fragment: '' }).toString();
};

function storedSetups(): StoredPageSetups {
	return ExtensionState.context?.globalState.get<StoredPageSetups>(STORAGE_KEY) ?? {};
};

/** The page setup saved for a source, if one was saved. */
export function getStoredPageSetup(source: vscode.Uri): PageSetup | undefined {
	const stored = storedSetups()[pageSetupSourceKey(source)];
	return stored ? normalizePageSetup(stored, defaultPageSetup(66, 132)) : undefined;
};

/** Saves (or replaces) the page setup of a source. */
export async function savePageSetup(source: vscode.Uri, setup: PageSetup): Promise<void> {
	const all = { ...storedSetups(), [pageSetupSourceKey(source)]: setup };
	await ExtensionState.context.globalState.update(STORAGE_KEY, all);
};

/** Forgets the page setup saved for a source, so the default applies again. */
export async function forgetPageSetup(source: vscode.Uri): Promise<void> {
	const all = { ...storedSetups() };
	delete all[pageSetupSourceKey(source)];
	await ExtensionState.context.globalState.update(STORAGE_KEY, all);
};

const PROGRAM_VALUES_KEY = 'prtf-edit.programValues';

type StoredProgramValues = { [sourceKey: string]: { [fieldName: string]: number } };

/**
 * The values saved for a source's program fields (&FIELD in BOX, LINE and POSITION), by field
 * name in uppercase, in the file's unit. Kept in VS Code, like the page setup, not in the source.
 */
export function getStoredProgramValues(source: vscode.Uri): { [fieldName: string]: number } {
	const all = ExtensionState.context?.globalState.get<StoredProgramValues>(PROGRAM_VALUES_KEY) ?? {};
	return { ...(all[pageSetupSourceKey(source)] ?? {}) };
};

/** Saves the values of a source's program fields; none left forgets them. */
export async function saveProgramValues(source: vscode.Uri, values: { [fieldName: string]: number }): Promise<void> {
	const all = { ...(ExtensionState.context?.globalState.get<StoredProgramValues>(PROGRAM_VALUES_KEY) ?? {}) };
	const key = pageSetupSourceKey(source);
	if (Object.keys(values).length > 0) {
		all[key] = values;
	} else {
		delete all[key];
	};
	await ExtensionState.context.globalState.update(PROGRAM_VALUES_KEY, all);
};

/** The setup used while none is saved: the given size, overflow at its last line, *SCS, 6 LPI, 10 CPI, *INCH. */
export function defaultPageSetup(rows: number, cols: number): PageSetup {
	return { devtype: DEFAULT_DEVTYPE, rows, cols, overflow: rows, lpi: DEFAULT_LPI, cpi: DEFAULT_CPI, uom: DEFAULT_UOM };
};

/**
 * Makes a usable page setup out of whatever was sent or stored: each value that isn't valid keeps
 * the fallback's, and the overflow line never goes past the page length.
 */
export function normalizePageSetup(raw: any, fallback: PageSetup): PageSetup {
	const size = (value: unknown, otherwise: number): number => {
		const n = Number(value);
		return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), MAX_PAGE_SIZE) : otherwise;
	};
	const oneOf = <T>(value: unknown, allowed: T[], otherwise: T): T => {
		const match = allowed.find(a => String(a) === String(value).trim().toUpperCase());
		return match ?? otherwise;
	};
	const rows = size(raw?.rows, fallback.rows);
	return {
		devtype: oneOf(raw?.devtype, DEVICE_TYPES, fallback.devtype),
		rows,
		cols: size(raw?.cols, fallback.cols),
		overflow: Math.min(size(raw?.overflow, Math.min(fallback.overflow, rows)), rows),
		lpi: oneOf(Number(raw?.lpi), LPI_VALUES, fallback.lpi),
		cpi: oneOf(Number(raw?.cpi), CPI_VALUES, fallback.cpi),
		uom: oneOf(raw?.uom, UOM_VALUES, fallback.uom)
	};
};

/** PRDEVT (in hex) to DEVTYPE. */
const DEVTYPE_BY_HEX: Record<string, string> = {
	'00': '*SCS', '01': '*IPDS', '02': '*AFPDS', '03': '*LINE', '04': '*AFPDSLINE', '05': '*USERASCII',
	'F0': '*SCS', 'F1': '*IPDS', 'F2': '*AFPDS', 'F3': '*LINE', 'F4': '*AFPDSLINE', 'F5': '*USERASCII'
};

/**
 * The page setup of a printer file already created, from what DSPFD gives for it. With
 * PAGESIZE(... *UOM) the page is measured in inches or centimeters: it becomes lines and print
 * positions at the file's own LPI and CPI. Anything not usable keeps `current`'s value, and a
 * size past what the preview shows is cut to it (see normalizePageSetup).
 */
export function pageSetupFromPrinterFile(attributes: PrinterFileAttributes, current: PageSetup): PageSetup {
	const lpi = attributes.lpi;
	const cpi = attributes.cpi;
	let rows: number;
	let cols: number;
	if (attributes.measurement === 'U') {
		const perInch = attributes.unit === 'C' ? 1 / 2.54 : 1;
		rows = Math.floor(attributes.pageLength * perInch * lpi);
		cols = Math.floor(attributes.pageWidth * perInch * cpi);
	} else {
		rows = attributes.lengthRows > 0 ? attributes.lengthRows : Math.floor(attributes.pageLength);
		cols = attributes.widthCols > 0 ? attributes.widthCols : Math.floor(attributes.pageWidth);
	};
	return normalizePageSetup({
		devtype: DEVTYPE_BY_HEX[attributes.devtypeHex],
		rows,
		cols,
		overflow: attributes.overflow,
		lpi,
		cpi,
		uom: attributes.unit === 'C' ? '*CM' : attributes.unit === 'I' ? '*INCH' : undefined
	}, current);
};
