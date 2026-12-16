import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { editedNumericPlaceholder } from '../prtf-edit.webview/prtf-edit.record-preview-panel';
import { srcLine, source, fieldNamed, useDefaultSettings } from './prtf-edit.test-helpers';

/** How a numeric field of `length`,`decimals` with the keyword `keyword` is drawn. */
function drawn(length: number, decimals: number, keyword: string): string | undefined {
	const elements = parseDocument(source(
		srcLine({ 17: 'R', 19: 'REC' }),
		srcLine({ 19: 'AMOUNT', 30: String(length).padStart(5, ' '), 35: 'S', 36: String(decimals).padStart(2, ' '), 38: 'O', 39: '  1', 42: '  1' }),
		srcLine({ 45: keyword })
	));
	const field = fieldNamed(elements, 'AMOUNT');
	return editedNumericPlaceholder(field, field.attributes ?? []);
}

suite('Preview: numbers with an edit code or edit word', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	test('EDTCDE(J): thousands, decimal point and sign', () => {
		assert.strictEqual(drawn(9, 2, 'EDTCDE(J)'), '9,999,999.99-');
	});

	test('EDTCDE(Z): as wide as the field, so the plain placeholder', () => {
		assert.strictEqual(drawn(9, 2, 'EDTCDE(Z)'), undefined);
	});

	test('EDTCDE(Y): a date', () => {
		assert.strictEqual(drawn(6, 0, 'EDTCDE(Y)'), '99/99/99');
	});

	test('EDTWRD: the edit word itself', () => {
		assert.strictEqual(drawn(6, 0, "EDTWRD('  /  /  ')"), '99/99/99');
	});

	test('without one, the plain placeholder', () => {
		assert.strictEqual(drawn(9, 2, 'COLOR(BLU)'), undefined);
	});
});
