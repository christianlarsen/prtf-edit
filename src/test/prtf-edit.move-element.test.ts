import * as assert from 'assert';
import { buildRepositionedLine, buildRepositionedColumnOnly, applySpaceBToLine, isEmptyKeywordOnlyLine } from '../prtf-edit.commands/prtf-edit.move-element';
import { srcLine } from './prtf-edit.test-helpers';

suite('Moving an element: the source line', () => {
	const line = srcLine({ 19: 'CUSTNAME', 30: '   30', 35: 'A', 38: 'O', 39: '  8', 42: '  1', 45: 'HIGHLIGHT' });

	test('a new Line and Position, and nothing else changes', () => {
		const moved = buildRepositionedLine(line, 12, 70);
		assert.strictEqual(moved, srcLine({ 19: 'CUSTNAME', 30: '   30', 35: 'A', 38: 'O', 39: ' 12', 42: ' 70', 45: 'HIGHLIGHT' }));
	});

	test('only the Position, for an element positioned by spacing', () => {
		const flowLine = srcLine({ 19: 'DESCR', 30: '   20', 35: 'A', 38: 'O', 42: ' 13' });
		assert.strictEqual(buildRepositionedColumnOnly(flowLine, 5), srcLine({ 19: 'DESCR', 30: '   20', 35: 'A', 38: 'O', 42: '  5' }));
	});

	test('SPACEB gets a new value, or goes away at 0', () => {
		const spaced = srcLine({ 45: 'SPACEB(1) COLOR(BLU)' });
		assert.strictEqual(applySpaceBToLine(spaced, 3), srcLine({ 45: 'SPACEB(3) COLOR(BLU)' }));
		assert.strictEqual(applySpaceBToLine(spaced, 0), srcLine({ 45: 'COLOR(BLU)' }));
	});

	test('a keyword line left empty is recognised, even with its indicators', () => {
		assert.strictEqual(isEmptyKeywordOnlyLine(srcLine({ 9: '30' })), true);
		assert.strictEqual(isEmptyKeywordOnlyLine(srcLine({ 45: 'SPACEA(1)' })), false);
	});
});
