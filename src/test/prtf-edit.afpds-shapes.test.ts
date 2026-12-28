import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { collectAfpdsShapes, findShapeKeywords, parseShape, findPosition, findFont, programFieldsOfRecord, recordProgramValues, collectAfpdsResources, RESOURCE_UNKNOWN_SIZE, parseBarcode, BARCODE_DEFAULTS } from '../prtf-edit.utils/prtf-edit.afpds-shapes';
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
		// Percentages, 0 to 100: 95 is a very light grey
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *RGB 95 95 95)'), 'rgb(242, 242, 242)');
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *RGB 100 0 0)'), 'rgb(255, 0, 0)');
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *CMYK 0 100 100 0)'), 'rgb(255, 0, 0)');
		assert.strictEqual(color('1 1 2 2 0.1 (*COLOR *RGB 101 0 0)'), undefined);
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
		assert.deepStrictEqual(items.map(it => it.name ?? it.text), ['HEADTXT', 'AMOUNT', 'WHERE', 'Total:']);
		const amount = items.find(it => it.name === 'AMOUNT')!;
		assert.deepStrictEqual(amount.afpPosition, { down: 9.8, across: 5.3, text: 'POSITION(9.8 5.3)' });
		assert.strictEqual(amount.text.length, 13);
	});
});

suite('AFPDS: program values', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	const records = source(
		srcLine({ 17: 'R', 19: 'GRID' }),
		srcLine({ 45: 'BOX(&TOP 0.5 &BOTTOM 7.5 0.01)' }),
		srcLine({ 45: 'LINE(&TOP 3.0 &BOTTOM *VRT 0.01)' }),
		srcLine({ 19: 'TOP', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' }),
		srcLine({ 19: 'BOTTOM', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' }),
		srcLine({ 17: 'R', 19: 'ROW' }),
		srcLine({ 19: '*NONE' }),
		srcLine({ 45: "'Item'" }),
		srcLine({ 45: 'POSITION(&ROWY 0.6)' }),
		srcLine({ 19: 'ROWY', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' })
	);

	test('the program fields a record places something with, each once', () => {
		const elements = parseDocument(records);
		assert.deepStrictEqual(programFieldsOfRecord(elements, 'GRID'), ['TOP', 'BOTTOM']);
		assert.deepStrictEqual(programFieldsOfRecord(elements, 'ROW'), ['ROWY']);
	});

	test('saved values are used; the others get examples down the page', () => {
		assert.deepStrictEqual(recordProgramValues(['TOP', 'BOTTOM'], {}, '*INCH'), { values: { TOP: 1, BOTTOM: 1.25 }, examples: ['TOP', 'BOTTOM'] });
		assert.deepStrictEqual(recordProgramValues(['TOP', 'BOTTOM'], { TOP: 3 }, '*INCH'), { values: { TOP: 3, BOTTOM: 1 }, examples: ['BOTTOM'] });
		assert.deepStrictEqual(recordProgramValues(['TOP'], {}, '*CM').values, { TOP: 2.5 });
	});

	test('a box and a line from program fields are drawn with their values', () => {
		const record = parseDocument(records).find(el => el.kind === 'record' && el.name === 'GRID')!;
		const { shapes, notDrawn } = collectAfpdsShapes((record as any).attributes, () => true, '*INCH', { TOP: 2, BOTTOM: 3 });
		assert.deepStrictEqual(notDrawn, []);
		assert.deepStrictEqual(shapes[0].rects[0], { top: 2, left: 0.5, height: { inches: 0.01 }, width: 7 });
		assert.deepStrictEqual(shapes[1].rects[0], { top: 2, left: 3, height: 3, width: { inches: 0.01 } });
		assert.ok(shapes[0].text.includes('&TOP'), 'the keyword is kept as written');
	});

	test('a POSITION from a program field is placed with its value', () => {
		const attributes = [{ kind: 'attribute' as const, lineIndex: 0, value: 'POSITION(&ROWY 0.6)' }];
		assert.deepStrictEqual(findPosition(attributes, undefined, { ROWY: 4.2 }), { down: 4.2, across: 0.6, text: 'POSITION(&ROWY 0.6)' });
		assert.strictEqual(findPosition(attributes, undefined, {}), 'program');
	});

	test('the preview places it with an example until a value is given', () => {
		const items = collectPageItems(parseDocument(records), 'ROW');
		assert.deepStrictEqual(items.map(it => [it.text, it.afpPosition?.down]), [['Item', 1]]);
	});
});

suite('AFPDS: FONT', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	const attribute = (value: string) => [{ kind: 'attribute' as const, lineIndex: 0, value }];

	test('its identifier and point size are read; a known one has its typeface', () => {
		assert.deepStrictEqual(findFont(attribute('FONT(2305 (*POINTSIZE 8))')), { fgid: 2305, pointSize: 8, typeface: { family: 'sans', bold: true } });
		assert.deepStrictEqual(findFont(attribute('FONT(2304 (*POINTSIZE 9.5 7))')), { fgid: 2304, pointSize: 9.5, typeface: { family: 'sans' } });
		// Times New Roman: roman, bold, italic and bold italic
		assert.deepStrictEqual([2308, 2309, 2310, 2311].map(fgid => findFont(attribute(`FONT(${fgid})`))?.typeface), [
			{ family: 'serif' }, { family: 'serif', bold: true }, { family: 'serif', italic: true }, { family: 'serif', bold: true, italic: true }
		]);
		assert.deepStrictEqual(findFont(attribute('FONT(99999)')), { fgid: 99999, pointSize: undefined, typeface: undefined });
		assert.deepStrictEqual(findFont(attribute('FONT(99999 (*POINTSIZE 7))'))?.pointSize, 7);
		assert.strictEqual(findFont(attribute('FONT(*VECTOR)')), undefined);
		assert.strictEqual(findFont(attribute('CHRID')), undefined);
	});

	test('a font at a fixed pitch is its pitch\'s size, whatever point size is asked', () => {
		assert.deepStrictEqual(findFont(attribute('FONT(85 (*POINTSIZE 20))')), { fgid: 85, pointSize: 10, typeface: { family: 'mono', cpi: 12 } });
		assert.strictEqual(findFont(attribute('FONT(11)'))?.pointSize, 12);
	});

	test('a field or constant with a Line and Position takes its own FONT, else its record\'s', () => {
		const items = collectPageItems(parseDocument(source(
			srcLine({ 17: 'R', 19: 'TOP' }),
			srcLine({ 45: 'FONT(2304 (*POINTSIZE 9))' }),
			srcLine({ 39: '  3', 42: ' 70', 45: "'Invoice:'" }),
			srcLine({ 19: 'TITLE', 30: '   30', 35: 'A', 38: 'O', 39: '  5', 42: '  3' }),
			srcLine({ 45: 'FONT(2304 (*POINTSIZE 20))' }),
			srcLine({ 19: 'PLAIN', 30: '   10', 35: 'A', 38: 'O', 39: '  6', 42: '  3' })
		)), 'TOP');
		assert.deepStrictEqual(items.map(it => [it.name ?? it.text, it.afpFont?.pointSize]), [['Invoice:', 9], ['TITLE', 20], ['PLAIN', 9]]);
	});

	test('a positioned item takes its own FONT, else its record\'s', () => {
		const items = collectPageItems(parseDocument(source(
			srcLine({ 17: 'R', 19: 'HEAD' }),
			srcLine({ 45: 'FONT(2304 (*POINTSIZE 9))' }),
			srcLine({ 19: '*NONE' }),
			srcLine({ 45: "'Total'" }),
			srcLine({ 45: 'POSITION(1.0 0.5)' }),
			srcLine({ 45: 'FONT(2305 (*POINTSIZE 11))' }),
			srcLine({ 19: 'NAME', 30: '   20', 35: 'A', 38: 'O' }),
			srcLine({ 45: 'POSITION(1.2 0.5)' })
		)), 'HEAD');
		assert.deepStrictEqual(items.map(it => [it.name ?? it.text, it.afpFont?.fgid, it.afpFont?.pointSize]), [['Total', 2305, 11], ['NAME', 2304, 9]]);
	});
});


suite('AFPDS: images, page segments and overlays', () => {
	const recordOf = (...lines: string[]) => parseDocument(source(srcLine({ 17: 'R', 19: 'LOGO' }), ...lines.map(text => srcLine({ 45: text }))))
		.find(el => el.kind === 'record') as any;
	const resourcesOf = (record: any, values?: Record<string, number>, uom = '*INCH') =>
		collectAfpdsResources(record.attributes ?? [], () => true, uom, values);

	test('PAGSEG and OVERLAY: placed down and across, at a standard size', () => {
		const { resources } = resourcesOf(recordOf('PAGSEG(MYLIB/PAGSEG5 3.527 4.162)', 'OVERLAY(MYOVL 11.219 0.2)'));
		assert.deepStrictEqual(resources.map(r => [r.keyword, r.name, r.top, r.left, r.sizeKnown]),
			[['PAGSEG', 'MYLIB/PAGSEG5', 3.527, 4.162, false], ['OVERLAY', 'MYOVL', 11.219, 0.2, false]]);
		assert.strictEqual(resources[0].width, RESOURCE_UNKNOWN_SIZE.width);
	});

	test('AFPRSC: its type, path and *SIZE (width then height)', () => {
		const [image] = resourcesOf(recordOf("AFPRSC('logo.jpg' *JFIF 0.5 6.0 +", "(*SIZE 1.50 1.00) +", "(*PATH '/home/me/img'))")).resources;
		assert.deepStrictEqual([image.name, image.type, image.path, image.top, image.left, image.width, image.height, image.sizeKnown],
			["'logo.jpg'", '*JFIF', "'/home/me/img'", 0.5, 6, 1.5, 1, true]);
	});

	test('PAGSEG\'s *SIZE is height then width; a quarter turn swaps them', () => {
		const [segment, turned] = resourcesOf(recordOf('PAGSEG(SIGN 9.0 1.0 (*SIZE 0.5 2.0))', 'PAGSEG(SIGN 9.0 4.0 (*SIZE 0.5 2.0)+', '(*ROTATION 90))')).resources;
		assert.deepStrictEqual([segment.width, segment.height], [2, 0.5]);
		assert.deepStrictEqual([turned.width, turned.height, turned.rotation], [0.5, 2, 90]);
	});

	test('measures from program fields take their values; names and paths are not program values', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'LOGO' }),
			srcLine({ 45: 'AFPRSC(&IMG *JFIF &ROW &COL -' }),
			srcLine({ 45: '(*SIZE 1.50 1.00) (*ROTATION &ROT) -' }),
			srcLine({ 45: '(*PATH &PATH))' }),
			srcLine({ 19: 'IMG', 30: '  150', 35: 'A', 38: 'P' }),
			srcLine({ 19: 'ROW', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' }),
			srcLine({ 19: 'COL', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' })
		));
		assert.deepStrictEqual(programFieldsOfRecord(elements, 'LOGO'), ['ROW', 'COL']);
		const record = elements.find(el => el.kind === 'record') as any;
		assert.deepStrictEqual(resourcesOf(record).notDrawn, ['AFPRSC']);
		const [image] = resourcesOf(record, { ROW: 0.15, COL: 6.5 }).resources;
		assert.deepStrictEqual([image.name, image.top, image.left, image.rotation], ['&IMG', 0.15, 6.5, 0]);
	});

	test('in centimeters with UOM *CM', () => {
		const [segment] = resourcesOf(recordOf('PAGSEG(LOGO 2.54 5.08)'), undefined, '*CM').resources;
		assert.deepStrictEqual([segment.top, segment.left], [1, 2]);
	});
});

suite('AFPDS: bar codes', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());
	const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.001, `${actual} is not ${expected}`);

	test('a linear code: height in lines, width from its modules, its text below', () => {
		const code = parseBarcode('CODE128 2', 10, inches)!;
		assert.strictEqual(code.shape, 'linear');
		assert.deepStrictEqual(code.height, { lines: 2 });
		close(code.width, (11 * 12 + 13) * BARCODE_DEFAULTS.module);
		assert.strictEqual(code.hri, 'below');
		assert.strictEqual(code.sizeKnown, false);
	});

	test('*SWIDTH is its width; with a height its size is known', () => {
		const code = parseBarcode('CODE128 2 (*SWIDTH 3.0)', 10, inches)!;
		assert.strictEqual(code.width, 3);
		assert.strictEqual(code.sizeKnown, true);
	});

	test('EAN13 has a fixed width; *HRITOP, *VRT and a numeric ID', () => {
		const ean = parseBarcode('EAN13 3', 12, inches)!;
		close(ean.width, 95 * BARCODE_DEFAULTS.module);
		assert.strictEqual(ean.sizeKnown, true);
		const turned = parseBarcode("17 X'01' 2 *HRITOP *VRT", 10, inches)!;
		assert.strictEqual(turned.id, 'CODE128');
		assert.strictEqual(turned.hri, 'top');
		assert.strictEqual(turned.vertical, true);
	});

	test('no height: the default; (n *UOM) in the file\'s unit', () => {
		assert.deepStrictEqual(parseBarcode('CODE128', 10, inches)!.height, { inches: BARCODE_DEFAULTS.height });
		const cm = parseBarcode('CODE128 (2.54 *UOM)', 10, (value) => value / 2.54)!;
		close((cm.height as { inches: number }).inches, 1);
	});

	test('QR Code: *SWIDTH, its version, and the X\'02\' modifier', () => {
		const sized = parseBarcode("QRCODE 1 X'02' (*SWIDTH 1.5) (*QRCODE 4 1 *TRIM)", 25, inches)!;
		assert.strictEqual(sized.shape, 'qr');
		assert.strictEqual(sized.width, 1.5);
		assert.deepStrictEqual(sized.height, { inches: 1.5 });
		assert.strictEqual(sized.warning, undefined);
		// Version 0: the smallest that holds 50 bytes at level M is 4 (33 modules)
		const auto = parseBarcode('QRCODE 1 (*QRCODE 0 1 *TRIM)', 50, inches)!;
		close(auto.width, 33 * BARCODE_DEFAULTS.module2d);
		assert.ok(auto.warning?.includes("X'02'"));
	});

	test('Data Matrix: its size in modules, or the smallest that holds the data', () => {
		close(parseBarcode('DATAMATRIX 1 (*DATAMATRIX 24 24)', 20, inches)!.width, 24 * BARCODE_DEFAULTS.module2d);
		close(parseBarcode('DATAMATRIX 1 (*DATAMATRIX *DFT *DFT)', 20, inches)!.width, 20 * BARCODE_DEFAULTS.module2d);
	});

	test('PDF417: its columns across, its rows times the height down', () => {
		const code = parseBarcode('PDF417 1 (*PDF417 5 *MIN 2)', 40, inches)!;
		close(code.width, (17 * 5 + 69) * BARCODE_DEFAULTS.pdf417Module);
		assert.deepStrictEqual(code.height, { lines: 7 });
	});

	test('a field with BARCODE carries it in the preview', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R BARS' }),
			srcLine({ 19: 'QR', 33: '25A', 38: 'O', 41: '5', 44: '5', 45: "BARCODE(QRCODE 1 X'02' +" }),
			srcLine({ 45: '(*SWIDTH 1.5))' })
		));
		const [item] = collectPageItems(elements, 'BARS');
		assert.strictEqual(item.barcode?.id, 'QRCODE');
		assert.strictEqual(item.barcode?.width, 1.5);
	});
});
