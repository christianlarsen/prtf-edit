import * as assert from 'assert';
import * as vscode from 'vscode';
import { defaultPageSetup, normalizePageSetup, pageSetupSourceKey, pageSetupFromPrinterFile } from '../prtf-edit.utils/prtf-edit.page-setup';
import { PrinterFileAttributes } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';
import { rowHeightEm } from '../prtf-edit.webview/prtf-edit.record-preview-panel';

suite('Page setup', () => {
	const fallback = defaultPageSetup(66, 132);

	test('the default is *SCS, 6 LPI, 10 CPI, with the overflow at the last line', () => {
		assert.deepStrictEqual(fallback, { devtype: '*SCS', rows: 66, cols: 132, overflow: 66, lpi: 6, cpi: 10, uom: '*INCH' });
	});

	test('valid values are kept', () => {
		const setup = normalizePageSetup({ devtype: '*afpds', rows: 51, cols: 198, overflow: 48, lpi: 8, cpi: 15, uom: '*cm' }, fallback);
		assert.deepStrictEqual(setup, { devtype: '*AFPDS', rows: 51, cols: 198, overflow: 48, lpi: 8, cpi: 15, uom: '*CM' });
	});

	test('fractional LPI and CPI values are kept', () => {
		const setup = normalizePageSetup({ ...fallback, lpi: 7.5, cpi: 13.3 }, fallback);
		assert.strictEqual(setup.lpi, 7.5);
		assert.strictEqual(setup.cpi, 13.3);
	});

	test('a value that is not valid keeps the fallback', () => {
		const setup = normalizePageSetup({ devtype: '*PDF', rows: 0, cols: 'x', overflow: -1, lpi: 5, cpi: 11, uom: '*MM' }, fallback);
		assert.deepStrictEqual(setup, fallback);
	});

	test('the page size is limited to 255', () => {
		const setup = normalizePageSetup({ ...fallback, rows: 400, cols: 378 }, fallback);
		assert.strictEqual(setup.rows, 255);
		assert.strictEqual(setup.cols, 255);
	});

	test('the overflow line never goes past the page length', () => {
		assert.strictEqual(normalizePageSetup({ ...fallback, rows: 40, overflow: 60 }, fallback).overflow, 40);
		assert.strictEqual(normalizePageSetup({ ...fallback, rows: 40, overflow: undefined }, fallback).overflow, 40);
	});

	test('sources are told apart by path; IBM i members ignore case', () => {
		const local = vscode.Uri.file('/tmp/invoice.prtf');
		assert.strictEqual(pageSetupSourceKey(local), `file:${local.fsPath}`);
		const lower = vscode.Uri.from({ scheme: 'member', path: '/mylib/qddssrc/invoice.prtf' });
		const upper = vscode.Uri.from({ scheme: 'member', path: '/MYLIB/QDDSSRC/INVOICE.PRTF' });
		assert.strictEqual(pageSetupSourceKey(lower), pageSetupSourceKey(upper));
	});
});

suite('Page setup read from the IBM i', () => {
	const current = defaultPageSetup(66, 132);
	/** What DSPFD gave for a printer file created with CRTPRTF's defaults. */
	const created: PrinterFileAttributes = {
		library: 'MYLIB', lengthRows: 66, widthCols: 132, pageLength: 66, pageWidth: 132,
		lpi: 6, cpi: 10, overflow: 60, measurement: 'R', unit: 'I', devtypeHex: '00'
	};

	test('a printer file with the defaults', () => {
		assert.deepStrictEqual(pageSetupFromPrinterFile(created, current), { devtype: '*SCS', rows: 66, cols: 132, overflow: 60, lpi: 6, cpi: 10, uom: '*INCH' });
	});

	test('another size, LPI, CPI and device type', () => {
		const setup = pageSetupFromPrinterFile({ ...created, lengthRows: 51, widthCols: 198, pageLength: 51, pageWidth: 198, lpi: 8, cpi: 15, overflow: 48, devtypeHex: '02' }, current);
		assert.deepStrictEqual(setup, { devtype: '*AFPDS', rows: 51, cols: 198, overflow: 48, lpi: 8, cpi: 15, uom: '*INCH' });
	});

	test('a size only in PRPGLN/PRPGWD (PRFSZL/PRFSZW at -1)', () => {
		const setup = pageSetupFromPrinterFile({ ...created, lengthRows: -1, widthCols: -1, pageLength: 70, pageWidth: 200 }, current);
		assert.strictEqual(setup.rows, 70);
		assert.strictEqual(setup.cols, 200);
	});

	test('a page measured in inches (*UOM) becomes lines and positions at its LPI and CPI', () => {
		// 11 x 8.5 inches at 6 LPI and 10 CPI
		const setup = pageSetupFromPrinterFile({ ...created, measurement: 'U', unit: 'I', pageLength: 11, pageWidth: 8.5 }, current);
		assert.strictEqual(setup.rows, 66);
		assert.strictEqual(setup.cols, 85);
	});

	test('a page measured in centimeters (*UOM)', () => {
		// A4, 29.7 x 21 cm, at 6 LPI and 10 CPI
		const setup = pageSetupFromPrinterFile({ ...created, measurement: 'U', unit: 'C', pageLength: 29.7, pageWidth: 21 }, current);
		assert.strictEqual(setup.rows, 70);
		assert.strictEqual(setup.cols, 82);
		assert.strictEqual(setup.uom, '*CM');
	});

	test('a stored setup from before the unit of measure gets *INCH', () => {
		const old = { devtype: '*SCS', rows: 51, cols: 198, overflow: 48, lpi: 8, cpi: 15 };
		assert.strictEqual(normalizePageSetup(old, current).uom, '*INCH');
	});

	test('an unknown device type keeps the current one', () => {
		assert.strictEqual(pageSetupFromPrinterFile({ ...created, devtypeHex: '09' }, { ...current, devtype: '*IPDS' }).devtype, '*IPDS');
	});
});

suite('Page proportions', () => {
	test('a line is as high as the paper says: 0.6 x CPI / LPI em', () => {
		assert.strictEqual(rowHeightEm(6, 10), 1);
		assert.strictEqual(rowHeightEm(6, 15), 1.5);
		assert.strictEqual(rowHeightEm(8, 15), 1.125);
	});

	test('never so low that lines of text run into each other', () => {
		assert.strictEqual(rowHeightEm(12, 10), 0.75);
	});
});
