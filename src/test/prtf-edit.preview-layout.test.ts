import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { collectPageItems, collectComposedPageItems, composedRecordPages, collectPageItemsWithOverlay } from '../prtf-edit.webview/prtf-edit.record-preview-panel';
import { srcLine, source, useDefaultSettings } from './prtf-edit.test-helpers';

/** Where each item prints: "row,col text". */
const printed = (items: { row: number; col: number; text: string; overlay?: boolean }[]) =>
	items.filter(it => !it.overlay).map(it => `${it.row},${it.col} ${it.text}`);

suite('Preview: what prints, with indicators on and off', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'HEADER' }),
		srcLine({ 8: 'N50', 39: '  1', 42: '  1', 45: "'ORIGINAL'" }),
		srcLine({ 9: '50', 39: '  1', 42: '  1', 45: "'COPY'" }),
		srcLine({ 19: 'RESNAME', 30: '    8', 35: 'A', 38: 'P' })
	));

	test('with every indicator off', () => {
		assert.deepStrictEqual(printed(collectPageItems(elements, 'HEADER')), ['1,1 ORIGINAL']);
	});

	test('with indicator 50 on', () => {
		assert.deepStrictEqual(printed(collectPageItems(elements, 'HEADER', new Set([50]))), ['1,1 COPY']);
	});
});

suite('Preview: spacing conditioned by an indicator', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'DETAIL' }),
		srcLine({ 45: 'SKIPB(5)' }),
		srcLine({ 42: '  1', 45: "'Item'" }),
		srcLine({ 42: '  1', 45: "'Total'" }),
		srcLine({ 9: '62', 45: 'SPACEB(2)' })
	));

	test('the SPACEB counts only when its indicator is on', () => {
		const rowOf = (items: { text: string; row: number }[]) => items.find(it => it.text === 'Total')?.row;
		assert.strictEqual(rowOf(collectPageItems(elements, 'DETAIL')), 5);
		assert.strictEqual(rowOf(collectPageItems(elements, 'DETAIL', new Set([62]))), 7);
	});
});

suite('Preview: a composed sequence', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'HEADER' }),
		srcLine({ 45: 'SKIPB(1) SPACEA(1)' }),
		srcLine({ 42: '  1', 45: "'Heading'" }),
		srcLine({ 17: 'R', 19: 'DETAIL' }),
		srcLine({ 45: 'SPACEA(1)' }),
		srcLine({ 42: '  1', 45: "'Line'" })
	));

	test('records print one after another', () => {
		const items = collectComposedPageItems(elements, [
			{ recordName: 'HEADER', repeat: 1, repeatOnPageBreak: false },
			{ recordName: 'DETAIL', repeat: 3, repeatOnPageBreak: false }
		], 66);
		assert.deepStrictEqual(printed(items), ['1,1 Heading', '2,1 Line', '3,1 Line', '4,1 Line']);
	});

	test('past the overflow line, printing goes on in a new page, with its header again', () => {
		const items = collectComposedPageItems(elements, [
			{ recordName: 'HEADER', repeat: 1, repeatOnPageBreak: true },
			{ recordName: 'DETAIL', repeat: 12, repeatOnPageBreak: false }
		], 10);
		const pages = [...new Set(items.map(it => it.page ?? 1))];
		assert.deepStrictEqual(pages, [1, 2]);
		const secondPage = items.filter(it => it.page === 2);
		assert.strictEqual(secondPage[0].text, 'Heading');
		assert.strictEqual(items.filter(it => it.text === 'Line').length, 12);
	});

	test('a record with only boxes and lines is placed on the page it prints on, once per page', () => {
		const withGrid = parseDocument(source(
			srcLine({ 17: 'R', 19: 'DETAIL' }),
			srcLine({ 45: 'SPACEA(1)' }),
			srcLine({ 42: '  1', 45: "'Line'" }),
			srcLine({ 17: 'R', 19: 'GRID' }),
			srcLine({ 45: 'BOX(1 1 2 2 *NARROW)' })
		));
		const placed = composedRecordPages(withGrid, [
			{ recordName: 'GRID', repeat: 2, repeatOnPageBreak: false },
			{ recordName: 'DETAIL', repeat: 12, repeatOnPageBreak: false },
			{ recordName: 'GRID', repeat: 1, repeatOnPageBreak: false }
		], 10);
		assert.deepStrictEqual(placed.filter(p => p.record.name === 'GRID').map(p => p.page), [1, 2]);
	});
});

suite('Preview: overlay', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	// A file-level SKIPB: "Repeat" used to show a single copy of the overlay with it (0.5.3)
	const elements = parseDocument(source(
		srcLine({ 45: 'SKIPB(1)' }),
		srcLine({ 17: 'R', 19: 'HEADER' }),
		srcLine({ 39: '  1', 42: '  1', 45: "'Heading'" }),
		srcLine({ 17: 'R', 19: 'DETAIL' }),
		srcLine({ 45: 'SPACEA(1)' }),
		srcLine({ 42: '  1', 45: "'Line'" })
	));

	test('the overlay record is drawn dimmed, behind the active one', () => {
		const items = collectPageItemsWithOverlay(elements, 'HEADER', 'DETAIL');
		assert.strictEqual(items.filter(it => it.overlay).length, 1);
		assert.deepStrictEqual(printed(items), ['1,1 Heading']);
	});

	test('"Repeat" tiles the overlay down the page, even with a file-level SKIPB', () => {
		const items = collectPageItemsWithOverlay(elements, 'HEADER', 'DETAIL', new Set(), true, 20);
		const rows = items.filter(it => it.overlay).map(it => it.row);
		assert.ok(rows.length > 1, 'only one copy of the overlay: ' + JSON.stringify(rows));
		assert.strictEqual(new Set(rows).size, rows.length, 'copies on the same row: ' + JSON.stringify(rows));
	});
});
