/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.page-setup.ts
*/

import * as vscode from 'vscode';
import { ExtensionState } from '../prtf-edit.states/state';
import { getIBMiSystemName } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';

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
};

/** DEVTYPE values of CRTPRTF. */
export const DEVICE_TYPES = ['*SCS', '*IPDS', '*AFPDS', '*AFPDSLINE', '*LINE', '*USERASCII'];
/** LPI values of CRTPRTF. */
export const LPI_VALUES = [3, 4, 6, 7.5, 8, 9, 12];
/** CPI values of CRTPRTF. */
export const CPI_VALUES = [5, 10, 12, 13.3, 15, 16.7, 18, 20];

export const DEFAULT_DEVTYPE = '*SCS';
export const DEFAULT_LPI = 6;
export const DEFAULT_CPI = 10;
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

/** The setup used while none is saved: the given size, overflow at its last line, *SCS, 6 LPI, 10 CPI. */
export function defaultPageSetup(rows: number, cols: number): PageSetup {
	return { devtype: DEFAULT_DEVTYPE, rows, cols, overflow: rows, lpi: DEFAULT_LPI, cpi: DEFAULT_CPI };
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
		cpi: oneOf(Number(raw?.cpi), CPI_VALUES, fallback.cpi)
	};
};
