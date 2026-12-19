import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { collectAfpdsShapes, findShapeKeywords, parseShape, findPosition } from '../prtf-edit.utils/prtf-edit.afpds-shapes';
import { collectPageItems } from '../prtf-edit.webview/prtf-edit.record-preview-panel';
import { srcLine, source, recordNamed, useDefaultSettings } from './prtf-edit.test-helpers';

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

	test('a color name, *RGB or *CMYK is kept; anything else is drawn black', () => {
		const color = (args: string) => parseShape('BOX', 'BOX', args, 0, inches)!.color;
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR RED)'), '#cc0000');
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *RGB 95 95 95)'), 'rgb(95, 95, 95)');
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *CMYK 0 255 255 0)'), 'rgb(255, 0, 0)');
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *RGB 300 0 0)'), undefined);
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *CIELAB 50 0 0)'), undefined);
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

suite('AFPDS: POSITION', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	const record = source(
		srcLine({ 17: 'R', 19: 'TITLE' }),
		srcLine({ 19: 'HEADTXT', 30: '   30', 35: 'A', 38: 'O', 45: 'POSITION(1.4 1.2)' }),
		srcLine({ 19: 'AMOUNT', 30: '    9', 35: 'S', 36: ' 2', 38: 'O', 45: 'POSITION(9.8 5.3)' }),
		srcLine({ 45: 'EDTCDE(J)' }),
		srcLine({ 19: 'WHERE', 30: '   10', 35: 'A', 38: 'O', 45: 'POSITION(&DOWN 2.0)' }),
		srcLine({ 19: '*NONE' }),
		srcLine({ 45: "'Total:'" }),
		srcLine({ 45: 'POSITION(9.8 4.0)' }),
		srcLine({ 19: 'DOWN', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' })
	);

	test('its two measures are read', () => {
		const elements = parseDocument(record);
		const field = elements.find(el => el.kind === 'field' && el.name === 'HEADTXT')!;
		assert.deepStrictEqual(findPosition((field as any).attributes), { down: 1.4, across: 1.2, text: 'POSITION(1.4 1.2)' });
	});

	test('a constant placed with POSITION starts with the name *NONE', () => {
		const elements = parseDocument(record);
		const constant = elements.find(el => el.kind === 'constant')!;
		assert.strictEqual(constant.name, "'Total:'");
		assert.deepStrictEqual(findPosition((constant as any).attributes), { down: 9.8, across: 4, text: 'POSITION(9.8 4.0)' });
		assert.ok(!elements.some(el => el.kind === 'field' && el.name === '*NONE'));
	});

	test('a place from a program field can not be known', () => {
		assert.strictEqual(findPosition([{ kind: 'attribute', lineIndex: 0, value: 'POSITION(&DOWN 2.0)' }]), 'program');
		assert.strictEqual(findPosition([{ kind: 'attribute', lineIndex: 0, value: 'EDTCDE(J)' }]), undefined);
	});

	test('a field placed with POSITION is on the page outside the grid, with its edited width', () => {
		const items = collectPageItems(parseDocument(record), 'TITLE');
		assert.deepStrictEqual(items.map(it => it.name ?? it.text), ['HEADTXT', 'AMOUNT', 'Total:']);
		const amount = items.find(it => it.name === 'AMOUNT')!;
		assert.deepStrictEqual(amount.afpPosition, { down: 9.8, across: 5.3, text: 'POSITION(9.8 5.3)' });
		assert.strictEqual(amount.text.length, 13);
	});
});
