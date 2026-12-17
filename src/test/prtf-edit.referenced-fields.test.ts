import * as assert from 'assert';
import { parseDocument, setReferencedFieldResolver } from '../prtf-edit.parser/prtf-edit.parser';
import { parseRefOverrides, applyRefOverrides, isDefinedInSource, hasCodedLength } from '../prtf-edit.utils/prtf-edit.referenced-definition';
import { parseRefKeyword, mapSqlTypeToDds, resolveFromSource, resolveReferencedField, getResolvedRef, clearResolvedRef, getPendingReferencedFields } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';
import { srcLine, source, fieldNamed, constantsOf } from './prtf-edit.test-helpers';

/** The part of a source line the parser reads overrides from: from position 6 on. */
const fromPosition6 = (line: string) => line.substring(5);

suite('Referenced fields: overrides in the length, type and decimals columns', () => {
	test('nothing coded: no overrides', () => {
		assert.strictEqual(parseRefOverrides(fromPosition6(srcLine({ 19: 'CUSTNAME', 29: 'R' }))), undefined);
	});

	test('a number replaces, "+n"/"-n" adds to the referenced definition', () => {
		const overrides = parseRefOverrides(fromPosition6(srcLine({ 19: 'AMOUNT', 29: 'R', 30: '   +2', 36: '-1' })));
		assert.deepStrictEqual(overrides, { lengthDelta: 2, decimalsDelta: -1 });
		assert.deepStrictEqual(applyRefOverrides({ type: 'S', length: 9, decimals: 2 }, overrides), { type: 'S', length: 11, decimals: 1 });
		assert.strictEqual(hasCodedLength(overrides), false);
	});

	test('length, type and decimals all coded: defined in the source', () => {
		const overrides = parseRefOverrides(fromPosition6(srcLine({ 19: 'TOTAL', 29: 'R', 30: '   11', 35: 'S', 36: ' 2' })));
		assert.deepStrictEqual(overrides, { length: 11, type: 'S', decimals: 2 });
		assert.strictEqual(isDefinedInSource(overrides), true);
		assert.strictEqual(hasCodedLength(overrides), true);
	});

	test('a character type drops the referenced field\'s decimals', () => {
		assert.deepStrictEqual(applyRefOverrides({ type: 'S', length: 7, decimals: 2 }, { type: 'A' }), { type: 'A', length: 7, decimals: 0 });
	});
});

suite('Referenced fields: the parser', () => {
	const lines = [
		srcLine({ 17: 'R', 19: 'DETAIL' }),
		srcLine({ 19: 'CUSTNAME', 29: 'R', 38: 'O', 39: '  1', 42: '  1', 45: 'REFFLD(CUSNAM CUSTMAST)' }),
		srcLine({ 42: ' +2', 45: "'Total'" })
	];

	teardown(() => setReferencedFieldResolver(undefined));

	test('not resolved: pending, no length, and what follows "+n" starts right after it', () => {
		const elements = parseDocument(source(...lines));
		const field = fieldNamed(elements, 'CUSTNAME');
		assert.strictEqual(field.reference, 'pending');
		assert.strictEqual(field.length, 0);
		assert.deepStrictEqual(field.refTarget, { fieldName: 'CUSNAM', file: 'CUSTMAST', library: undefined, recordFormat: undefined });
		assert.strictEqual(constantsOf(elements, 'DETAIL')[0].column, 3);
		assert.strictEqual(getPendingReferencedFields(elements).length, 1);
	});

	test('resolved: its length places what follows "+n"', () => {
		setReferencedFieldResolver((record, name) => record === 'DETAIL' && name === 'CUSTNAME' ? { type: 'A', length: 30, decimals: 0 } : undefined);
		const elements = parseDocument(source(...lines));
		const field = fieldNamed(elements, 'CUSTNAME');
		assert.deepStrictEqual([field.reference, field.type, field.length], ['resolved', 'A', 30]);
		// Columns 1 to 30, two positions after: column 33
		assert.strictEqual(constantsOf(elements, 'DETAIL')[0].column, 33);
		assert.strictEqual(getPendingReferencedFields(elements).length, 0);
	});

	test('REFFLD() is read with other keywords on the same line', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'DETAIL' }),
			srcLine({ 19: 'CUSTNAME', 29: 'R', 38: 'O', 42: '  1', 45: 'REFFLD(NAME CUSTOMER) SPACEB(1)' }),
			srcLine({ 19: 'COUNTRY', 29: 'R', 38: 'O', 42: '  1', 45: 'SPACEB(1) REFFLD(CUSR/CTRY LIB/CUST)' })
		));
		assert.deepStrictEqual(fieldNamed(elements, 'CUSTNAME').refTarget, { fieldName: 'NAME', file: 'CUSTOMER', library: undefined, recordFormat: undefined });
		assert.deepStrictEqual(fieldNamed(elements, 'COUNTRY').refTarget, { fieldName: 'CTRY', file: 'CUST', library: 'LIB', recordFormat: 'CUSR' });
	});

	test('length, type and decimals coded: defined here, nothing to resolve', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'DETAIL' }),
			srcLine({ 19: 'TOTAL', 29: 'R', 30: '   11', 35: 'S', 36: ' 2', 38: 'O', 39: '  1', 42: '  1', 45: 'REFFLD(AMOUNT)' })
		));
		const field = fieldNamed(elements, 'TOTAL');
		assert.deepStrictEqual([field.reference, field.length, field.decimals], ['defined', 11, 2]);
	});
});

suite('Referenced fields: resolving', () => {
	test('REF() and REFFLD() file targets', () => {
		assert.deepStrictEqual(parseRefKeyword('REF(CUSTREF)'), { file: 'CUSTREF', library: undefined, recordFormat: undefined });
		assert.deepStrictEqual(parseRefKeyword('REF(*LIBL/CUSTREF CUSTR)'), { file: 'CUSTREF', library: '*LIBL', recordFormat: 'CUSTR' });
		assert.strictEqual(parseRefKeyword('REFFLD(X)'), undefined);
		assert.deepStrictEqual(parseRefKeyword('INDARA REF(MYLIB/CUSTREF)'), { file: 'CUSTREF', library: 'MYLIB', recordFormat: undefined });
	});

	test('database types print as printer-file types', () => {
		assert.deepStrictEqual(mapSqlTypeToDds('DECIMAL', 9, 2), { type: 'S', length: 9, decimals: 2 });
		assert.deepStrictEqual(mapSqlTypeToDds('CHAR', 30, 0), { type: 'A', length: 30, decimals: 0 });
		assert.deepStrictEqual(mapSqlTypeToDds('DATE', 10, 0), { type: 'L', length: 10, decimals: 0 });
	});

	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'HEADER' }),
		srcLine({ 19: 'AMOUNT', 30: '    9', 35: 'S', 36: ' 2', 38: 'O', 39: '  1', 42: '  1' }),
		srcLine({ 17: 'R', 19: 'DETAIL' }),
		srcLine({ 19: 'TOTAL', 29: 'R', 30: '   +2', 38: 'O', 39: '  1', 42: '  1', 45: 'REFFLD(AMOUNT)' }),
		srcLine({ 19: 'LATER', 29: 'R', 38: 'O', 39: '  2', 42: '  1', 45: 'REFFLD(NOWHERE *SRC)' })
	));

	test('no file in REFFLD() and no REF(): the field earlier in the same source', async () => {
		const uri = 'test:/refs.prtf';
		const resolved = await resolveReferencedField(uri, fieldNamed(elements, 'TOTAL'), elements);
		assert.deepStrictEqual(resolved, { type: 'S', length: 9, decimals: 2 });
		// The cache keeps the referenced definition; the field's own "+2" applies on top
		assert.deepStrictEqual(getResolvedRef(uri, 'DETAIL', 'TOTAL', fieldNamed(elements, 'TOTAL').refOverrides), { type: 'S', length: 11, decimals: 2 });
		clearResolvedRef(uri);
		assert.strictEqual(getResolvedRef(uri, 'DETAIL', 'TOTAL'), undefined);
	});

	test('a field not defined before it in the source is an error', () => {
		assert.throws(() => resolveFromSource(fieldNamed(elements, 'LATER'), 'NOWHERE', undefined, elements), /not found before it/);
	});
});
