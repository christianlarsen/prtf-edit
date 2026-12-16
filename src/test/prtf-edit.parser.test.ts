import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { srcLine, source, fieldNamed, constantsOf, recordNamed } from './prtf-edit.test-helpers';

suite('Parser: records with an explicit Line', () => {
	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'HEADER' }),
		srcLine({ 39: '  1', 42: '  1', 45: "'Customer:'" }),
		srcLine({ 19: 'CUSTNAME', 30: '   30', 35: 'A', 38: 'O', 42: ' +2' }),
		srcLine({ 19: 'INVNBR', 30: '    8', 35: 'S', 36: ' 0', 38: 'O', 39: '  3', 42: ' 10' }),
		srcLine({ 42: ' 40', 45: "'Page'" })
	));

	test('records, fields and constants are found', () => {
		assert.deepStrictEqual(recordNamed(elements, 'HEADER').name, 'HEADER');
		assert.strictEqual(constantsOf(elements, 'HEADER').length, 2);
		assert.strictEqual(fieldNamed(elements, 'CUSTNAME').length, 30);
		assert.strictEqual(fieldNamed(elements, 'INVNBR').type, 'S');
		assert.strictEqual(fieldNamed(elements, 'INVNBR').decimals, 0);
	});

	test('Line and Position give the row and column', () => {
		const invnbr = fieldNamed(elements, 'INVNBR');
		assert.deepStrictEqual([invnbr.row, invnbr.column, invnbr.positionSource], [3, 10, 'explicit']);
	});

	test('"+n" is n positions after the end of the element before', () => {
		// 'Customer:' takes columns 1 to 9: two positions after it is column 12
		const custname = fieldNamed(elements, 'CUSTNAME');
		assert.deepStrictEqual([custname.row, custname.column], [1, 12]);
	});

	test('a blank Line stays on the row of the element before', () => {
		const page = constantsOf(elements, 'HEADER')[1];
		assert.deepStrictEqual([page.row, page.column], [3, 40]);
	});
});

suite('Parser: records positioned by spacing (flow)', () => {
	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'DETAIL' }),
		srcLine({ 45: 'SKIPB(10)' }),
		srcLine({ 19: 'ITEM', 30: '   10', 35: 'A', 38: 'O', 42: '  1' }),
		srcLine({ 19: 'DESCR', 30: '   20', 35: 'A', 38: 'O', 42: ' 15' }),
		srcLine({ 19: 'NOTE', 30: '   20', 35: 'A', 38: 'O', 42: ' 15' }),
		srcLine({ 45: 'SPACEB(2)' })
	));

	test('the record\'s SKIPB puts the first line on that row', () => {
		const item = fieldNamed(elements, 'ITEM');
		assert.deepStrictEqual([item.row, item.column, item.positionSource], [10, 1, 'flow']);
	});

	test('without spacing of its own, an element stays on the same row', () => {
		assert.strictEqual(fieldNamed(elements, 'DESCR').row, 10);
	});

	test('SPACEB moves an element that many rows down', () => {
		assert.strictEqual(fieldNamed(elements, 'NOTE').row, 12);
	});
});

suite('Parser: indicators', () => {
	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'TOTAL' }),
		srcLine({ 8: 'N50', 39: '  1', 42: '  1', 45: "'ORIGINAL'" }),
		srcLine({ 9: '50', 39: '  1', 42: '  1', 45: "'COPY'" }),
		srcLine({ 9: '60', 11: 'N61', 19: 'AMOUNT', 30: '    9', 35: 'S', 36: ' 2', 38: 'O', 39: '  2', 42: '  1' })
	));

	test('an indicator, and an N before it', () => {
		const [original, copy] = constantsOf(elements, 'TOTAL');
		assert.deepStrictEqual(original.indicators?.map(i => [i.number, i.active]), [[50, false]]);
		assert.deepStrictEqual(copy.indicators?.map(i => [i.number, i.active]), [[50, true]]);
	});

	test('several indicators on one line are ANDed', () => {
		const amount = fieldNamed(elements, 'AMOUNT');
		assert.deepStrictEqual(amount.indicators?.map(i => [i.number, i.active, i.group]), [[60, true, 0], [61, false, 0]]);
	});
});

suite('Parser: usage P', () => {
	test('a field used only by the program never prints', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'REC' }),
			srcLine({ 19: 'RESNAME', 30: '    8', 35: 'A', 38: 'P' })
		));
		assert.strictEqual(fieldNamed(elements, 'RESNAME').programToSystem, true);
	});
});
