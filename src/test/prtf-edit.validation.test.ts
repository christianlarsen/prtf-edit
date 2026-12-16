import * as assert from 'assert';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { validatePositioningConflicts } from '../prtf-edit.validation/prtf-edit.validation';
import { srcLine, source } from './prtf-edit.test-helpers';

suite('Checks: a record mixing Line with spacing keywords', () => {
	test('the record, the spacing keyword and the Line are each flagged', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'MIXED' }),
			srcLine({ 39: '  2', 42: '  1', 45: "'Total'" }),
			srcLine({ 45: 'SPACEA(1)' })
		));
		const found = validatePositioningConflicts(elements).map(d => [d.code, d.range.start.line]);
		assert.deepStrictEqual(found, [['CPD5238', 0], ['CPD7826', 2], ['CPD7860', 1]]);
	});

	test('records with only one of the two are fine', () => {
		const elements = parseDocument(source(
			srcLine({ 17: 'R', 19: 'LINES' }),
			srcLine({ 39: '  2', 42: '  1', 45: "'Total'" }),
			srcLine({ 17: 'R', 19: 'FLOW' }),
			srcLine({ 45: 'SPACEA(1)' }),
			srcLine({ 42: '  1', 45: "'Line'" })
		));
		assert.strictEqual(validatePositioningConflicts(elements).length, 0);
	});
});
