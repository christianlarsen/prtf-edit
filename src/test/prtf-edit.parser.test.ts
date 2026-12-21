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

suite('Parser: "+n" after an edited field', () => {
	// As STRRLU places it: AMOUNT prints "9,999,999.99-" (13 positions), the constant 2 after it
	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'HEADER', 45: 'SKIPB(3)' }),
		srcLine({ 19: 'AMOUNT', 30: '    9', 35: 'S', 36: ' 2', 38: 'O', 42: '  1', 45: 'EDTCDE(J)' }),
		srcLine({ 42: ' +2', 45: "'<- AMOUNT'" }),
		srcLine({ 19: 'ORDERDATE', 30: '    6', 35: 'S', 36: ' 0', 38: 'O', 42: ' +1', 45: "EDTWRD('  /  /  ')" }),
		srcLine({ 42: ' +1', 45: "'<- DATE'" }),
		srcLine({ 19: 'QTY', 30: '    5', 35: 'S', 36: ' 0', 38: 'O', 42: ' +1' }),
		srcLine({ 42: ' +1', 45: "'<- QTY'" })
	));
	const [afterAmount, afterDate, afterQty] = constantsOf(elements, 'HEADER');

	test('EDTCDE: counts from the edited width', () => {
		assert.strictEqual(afterAmount.column, 16);
	});

	test('EDTWRD: counts from the edit word\'s width', () => {
		// '<- AMOUNT' takes 16 to 24; ORDERDATE at 26, 8 positions ("99/99/99"): 26 + 8 + 1
		assert.strictEqual(fieldNamed(elements, 'ORDERDATE').column, 26);
		assert.strictEqual(afterDate.column, 35);
	});

	test('without editing: counts from the length', () => {
		// '<- DATE' takes 35 to 41; QTY at 43, 5 positions: 43 + 5 + 1
		assert.strictEqual(fieldNamed(elements, 'QTY').column, 43);
		assert.strictEqual(afterQty.column, 49);
	});
});

suite('Parser: "+n" after an edited PAGNBR', () => {
	test('EDTCDE with a thousands separator: 5 positions', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'HEADER' }),
			srcLine({ 39: '  1', 42: ' 10', 45: 'PAGNBR EDTCDE(1)' }),
			srcLine({ 42: ' +1', 45: "'<- PAGE'" }),
			srcLine({ 39: '  2', 42: ' 10', 45: 'PAGNBR' }),
			srcLine({ 42: ' +1', 45: "'<- PAGE'" })
		));
		const constants = constantsOf(elements, 'HEADER');
		// "9,999" at 10 to 14; a plain PAGNBR "9999" at 10 to 13
		assert.strictEqual(constants[1].column, 16);
		assert.strictEqual(constants[3].column, 15);
	});
});

suite('Parser: edited widths, as STRRLU shows them', () => {
	// Each field at column 1 on its own line, a constant at "+2" after it: the constant starts at
	// the field's printed width + 3. Widths taken from STRRLU with this same source.
	const cases: [string, number, number, string, number][] = [
		['E1', 9, 2, 'EDTCDE(1)', 12], ['E2', 9, 2, 'EDTCDE(2)', 12],
		['E3', 9, 2, 'EDTCDE(3)', 10], ['E4', 9, 2, 'EDTCDE(4)', 10],
		['EA', 9, 2, 'EDTCDE(A)', 14], ['EB', 9, 2, 'EDTCDE(B)', 14],
		['EC', 9, 2, 'EDTCDE(C)', 12], ['ED', 9, 2, 'EDTCDE(D)', 12],
		['EJ', 9, 2, 'EDTCDE(J)', 13], ['EK', 9, 2, 'EDTCDE(K)', 13],
		['EL', 9, 2, 'EDTCDE(L)', 11], ['EM', 9, 2, 'EDTCDE(M)', 11],
		['EN', 9, 2, 'EDTCDE(N)', 13], ['EO', 9, 2, 'EDTCDE(O)', 13],
		['EP', 9, 2, 'EDTCDE(P)', 11], ['EQ', 9, 2, 'EDTCDE(Q)', 11],
		['EZ', 9, 2, 'EDTCDE(Z)', 9],
		['E1NODEC', 7, 0, 'EDTCDE(1)', 9], ['EJNODEC', 7, 0, 'EDTCDE(J)', 10],
		['E1AST', 9, 2, 'EDTCDE(1 *)', 12],
		['EY', 6, 0, 'EDTCDE(Y)', 8], ['EW', 8, 0, 'EDTCDE(W)', 10],
		['EWRD1', 7, 2, "EDTWRD('  .   ,  ')", 9], ['EWRD2', 6, 0, "EDTWRD('  /  /  ')", 8],
		['PLAIN', 9, 2, '', 9]
	];
	const lines = [srcLine({ 17: 'R', 19: 'EDITS' })];
	cases.forEach(([name, length, decimals, keyword], i) => {
		const line = String(i + 1).padStart(3);
		lines.push(srcLine({ 19: name, 30: String(length).padStart(5), 35: 'S', 36: String(decimals).padStart(2), 38: 'O', 39: line, 42: '  1', 45: keyword }));
		lines.push(srcLine({ 42: ' +2', 45: `'<- ${name}'` }));
	});
	const elements = parseDocument(source(...lines));
	const constants = constantsOf(elements, 'EDITS');

	cases.forEach(([name, , , keyword, width], i) => {
		test(`${name} ${keyword || '(no editing)'}: ${width} positions`, () => {
			assert.strictEqual(constants[i].column, width + 3);
		});
	});
});

suite('Parser: keywords continued on the next line', () => {
	const reffldOf = (...keywordLines: string[]) => {
		const [first, ...rest] = keywordLines;
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'DETAIL' }),
			srcLine({ 19: 'CUSNAM', 29: 'R', 38: 'O', 39: '  1', 42: '  2', 45: first }),
			...rest.map(text => srcLine({ 45: text }))
		));
		const field = elements.find(el => el.kind === 'field') as any;
		return { value: field.attributes[0].value, target: field.refTarget };
	};
	const qualified = { fieldName: 'CUSNAME', recordFormat: 'CUSREC', file: 'CUSTOMERS', library: 'SALESLIB' };

	test('split between its parameters, with + or -', () => {
		assert.deepStrictEqual(reffldOf('REFFLD(CUSREC/CUSNAME +', 'SALESLIB/CUSTOMERS)').target, qualified);
		assert.deepStrictEqual(reffldOf('REFFLD(CUSREC/CUSNAME -', 'SALESLIB/CUSTOMERS)').target, qualified);
	});

	test('split in the middle of a name: joined back whole', () => {
		assert.deepStrictEqual(reffldOf('REFFLD(CUSREC/CUSNAME SALESLIB/CUS+', '      TOMERS)').target, qualified);
		assert.deepStrictEqual(reffldOf('REFFLD(CUSREC/CUSNAME SALESLIB/CUS-', 'TOMERS)').target, qualified);
	});

	test('after -, the next line\'s leading blanks are kept', () => {
		assert.strictEqual(reffldOf("TEXT('Customer -", "   name')").value, "TEXT('Customer    name')");
	});
});

suite('Parser: keywords on the lines after a field', () => {
	// As STRRLU writes a source: each keyword on its own line, under its field
	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'HEADER', 45: 'SKIPB(3)' }),
		srcLine({ 7: ' ', 8: ' 79', 19: 'RCNIF', 29: 'R', 38: 'O', 42: ' 87' }),
		srcLine({ 45: 'REFFLD(RRFRACA/RCNIF QS36F/RFRACA)' }),
		srcLine({ 45: 'CHRID' }),
		srcLine({ 19: 'CDNOMB', 29: 'R', 38: 'O', 39: '  2', 42: ' 49' }),
		srcLine({ 45: 'REFFLD(RCLIENDI/CDNOMB QS36F/CLIEND-' }),
		srcLine({ 45: 'IR)' }),
		srcLine({ 19: 'AMOUNT', 30: '    9', 35: 'S', 36: ' 2', 38: 'O', 39: '  3', 42: '  1' }),
		srcLine({ 45: 'EDTCDE(J)' }),
		srcLine({ 42: ' +2', 45: "'<- AMOUNT'" })
	));

	test('a REFFLD on its own line names the referenced file', () => {
		assert.deepStrictEqual(fieldNamed(elements, 'RCNIF').refTarget,
			{ fieldName: 'RCNIF', recordFormat: 'RRFRACA', file: 'RFRACA', library: 'QS36F' });
		assert.deepStrictEqual(fieldNamed(elements, 'CDNOMB').refTarget,
			{ fieldName: 'CDNOMB', recordFormat: 'RCLIENDI', file: 'CLIENDIR', library: 'QS36F' });
	});

	test('"+n" after a field counts from its edited width, with EDTCDE on its own line', () => {
		// AMOUNT prints "9,999,999.99-" (13 positions) from 1: the constant 2 after it, at 16
		assert.strictEqual(constantsOf(elements, 'HEADER')[0].column, 16);
	});
});
