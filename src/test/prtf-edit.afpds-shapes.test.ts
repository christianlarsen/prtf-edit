import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { collectAfpdsShapes, findShapeKeywords, parseShape } from '../prtf-edit.utils/prtf-edit.afpds-shapes';
import { srcLine, source, recordNamed } from './prtf-edit.test-helpers';

const inches = (value: number) => value;

suite('AFPDS shapes: BOX and LINE', () => {
	test('several keywords on one line, a color group included', () => {
		const found = findShapeKeywords('BOX(1 1 2 2 0.1 (*COLOR RED)) LINE(3 0.5 7.5 *HRZ *NARROW) SPACEB(1)');
		assert.deepStrictEqual(found.map(f => f.keyword), ['BOX', 'LINE']);
		assert.strictEqual(found[0].text, 'BOX(1 1 2 2 0.1 (*COLOR RED))');
	});

	test('a box is four edges, drawn on its inside', () => {
		const box = parseShape('BOX', 'BOX(1.0 1.0 2.0 7.5 0.05)', '1.0 1.0 2.0 7.5 0.05', 3, inches)!;
		assert.deepStrictEqual(box.rects, [
			{ top: 1, left: 1, height: { inches: 0.05 }, width: 6.5 },
			{ top: 2, left: 1, height: { inches: 0.05, fromEnd: true }, width: 6.5 },
			{ top: 1, left: 1, height: 1, width: { inches: 0.05 } },
			{ top: 1, left: 7.5, height: 1, width: { inches: 0.05, fromEnd: true } }
		]);
		assert.strictEqual(box.lineIndex, 3);
	});

	test('the corners can be given in any order', () => {
		const box = parseShape('BOX', 'BOX', '2 7.5 1 1 0.05', 0, inches)!;
		assert.deepStrictEqual(box.rects[0], { top: 1, left: 1, height: { inches: 0.05 }, width: 6.5 });
	});

	test('special widths are drawn in pixels', () => {
		assert.deepStrictEqual(parseShape('LINE', 'LINE', '3 0.5 7.5 *HRZ *NARROW', 0, inches)!.rects[0].height, { px: 1 });
		assert.deepStrictEqual(parseShape('BOX', 'BOX', '0.5 0.5 10.5 8 *MEDIUM', 0, inches)!.rects[0].height, { px: 2 });
		assert.deepStrictEqual(parseShape('BOX', 'BOX', '0.5 0.5 10.5 8 *WIDE', 0, inches)!.rects[0].height, { px: 3 });
	});

	test('a horizontal line grows down, or up with *TOP', () => {
		assert.deepStrictEqual(parseShape('LINE', 'LINE', '9 1 6.5 *HRZ 0.1', 0, inches)!.rects[0], { top: 9, left: 1, height: { inches: 0.1 }, width: 6.5 });
		assert.deepStrictEqual(parseShape('LINE', 'LINE', '9 1 6.5 *HRZ 0.1 *TOP', 0, inches)!.rects[0], { top: 9, left: 1, height: { inches: 0.1, fromEnd: true }, width: 6.5 });
	});

	test('a vertical line grows right, or left with *LEFT', () => {
		assert.deepStrictEqual(parseShape('LINE', 'LINE', '3 4.25 6 *VRT 0.1', 0, inches)!.rects[0], { top: 3, left: 4.25, height: 6, width: { inches: 0.1 } });
		assert.deepStrictEqual(parseShape('LINE', 'LINE', '3 4.25 6 *VRT 0.1 *LEFT', 0, inches)!.rects[0].width, { inches: 0.1, fromEnd: true });
	});

	test('a named color is kept; anything else is drawn black', () => {
		assert.strictEqual(parseShape('BOX', 'BOX', '1 1 2 2 0.1 (*COLOR RED)', 0, inches)!.color, '#cc0000');
		assert.strictEqual(parseShape('BOX', 'BOX', '1 1 2 2 0.1 (*COLOR *RGB 20 15 75)', 0, inches)!.color, undefined);
	});

	test('a value from a program field, or a missing parameter, is not drawn', () => {
		assert.strictEqual(parseShape('BOX', 'BOX', '1.2 &FLD2 5.1 &FLD4 0.2', 0, inches), undefined);
		assert.strictEqual(parseShape('LINE', 'LINE', '1 1 4 *HRZ', 0, inches), undefined);
		assert.strictEqual(parseShape('LINE', 'LINE', '1 1 4 *DIAG 0.1', 0, inches), undefined);
	});

	test('centimeters become inches', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'FRAME' }),
			srcLine({ 45: 'LINE(2.54 5.08 25.4 *HRZ 0.254)' })
		));
		const { shapes } = collectAfpdsShapes(recordNamed(elements, 'FRAME').attributes ?? [], () => true, '*CM');
		assert.deepStrictEqual(shapes[0].rects[0], { top: 1, left: 2, height: { inches: 0.1 }, width: 10 });
	});

	test('a keyword continued with "+" is read whole', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'FRAME' }),
			srcLine({ 45: 'BOX(9.5 5.0 10.2 7.5 *WIDE +' }),
			srcLine({ 45: '(*COLOR RED))' })
		));
		const { shapes, notDrawn } = collectAfpdsShapes(recordNamed(elements, 'FRAME').attributes ?? [], () => true, '*INCH');
		assert.strictEqual(shapes.length, 1);
		assert.strictEqual(shapes[0].color, '#cc0000');
		assert.deepStrictEqual(notDrawn, []);
	});

	test('what can not be drawn is listed by keyword; what its indicators turn off is left out', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'FRAME' }),
			srcLine({ 45: 'BOX(1 &FLD 2 3 0.1)' }),
			srcLine({ 8: '01', 45: 'LINE(1 1 4 *HRZ 0.1)' })
		));
		const { shapes, notDrawn } = collectAfpdsShapes(recordNamed(elements, 'FRAME').attributes ?? [], attr => (attr.indicators ?? []).length === 0, '*INCH');
		assert.strictEqual(shapes.length, 0);
		assert.deepStrictEqual(notDrawn, ['BOX']);
	});
});
