import * as assert from 'assert';
import * as vscode from 'vscode';
import { defaultPageSetup, normalizePageSetup, pageSetupSourceKey } from '../prtf-edit.utils/prtf-edit.page-setup';

suite('Page setup', () => {
	const fallback = defaultPageSetup(66, 132);

	test('the default is *SCS, 6 LPI, 10 CPI, with the overflow at the last line', () => {
		assert.deepStrictEqual(fallback, { devtype: '*SCS', rows: 66, cols: 132, overflow: 66, lpi: 6, cpi: 10 });
	});

	test('valid values are kept', () => {
		const setup = normalizePageSetup({ devtype: '*afpds', rows: 51, cols: 198, overflow: 48, lpi: 8, cpi: 15 }, fallback);
		assert.deepStrictEqual(setup, { devtype: '*AFPDS', rows: 51, cols: 198, overflow: 48, lpi: 8, cpi: 15 });
	});

	test('fractional LPI and CPI values are kept', () => {
		const setup = normalizePageSetup({ ...fallback, lpi: 7.5, cpi: 13.3 }, fallback);
		assert.strictEqual(setup.lpi, 7.5);
		assert.strictEqual(setup.cpi, 13.3);
	});

	test('a value that is not valid keeps the fallback', () => {
		const setup = normalizePageSetup({ devtype: '*PDF', rows: 0, cols: 'x', overflow: -1, lpi: 5, cpi: 11 }, fallback);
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
