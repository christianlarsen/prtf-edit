import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { PrtfRecord } from '../prtf-edit.model/prtf-edit.model';
import { recordShapes, shapeDraftOf, shapeKeywordText, keywordZoneLines, newShapeDraft, writeShape } from '../prtf-edit.commands/prtf-edit.edit-shapes';
import { srcLine, source, useDefaultSettings } from './prtf-edit.test-helpers';

suite('Edit BOX and LINE', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	test('a keyword is read into its values, and written back the same', () => {
		const box = shapeDraftOf('BOX', '&GY1 0.150 &GY2 7.520 0.160 (*COLOR *RGB 95 95 95)');
		assert.deepStrictEqual(box, { keyword: 'BOX', top: '&GY1', left: '0.150', bottom: '&GY2', right: '7.520', width: '0.160', color: '(*COLOR *RGB 95 95 95)' });
		assert.strictEqual(shapeKeywordText(box), 'BOX(&GY1 0.150 &GY2 7.520 0.160 (*COLOR *RGB 95 95 95))');
		const line = shapeDraftOf('LINE', '9 1 6.5 *hrz 0.1 *top');
		assert.deepStrictEqual(line, { keyword: 'LINE', down: '9', across: '1', length: '6.5', direction: '*HRZ', width: '0.1', pad: '*TOP', color: undefined });
		assert.strictEqual(shapeKeywordText(line), 'LINE(9 1 6.5 *HRZ 0.1 *TOP)');
		assert.strictEqual(shapeKeywordText(newShapeDraft('BOX', '*INCH')), 'BOX(1 0.5 2 8 *NARROW)');
	});

	test('a long keyword is split over keyword-zone lines, each continued with " +"', () => {
		const lines = keywordZoneLines('BOX(&GY1 0.150 &GY2 7.520 0.160 (*COLOR *RGB 95 95 95))');
		assert.deepStrictEqual(lines, ['BOX(&GY1 0.150 &GY2 7.520 0.160 +', '(*COLOR *RGB 95 95 95))']);
		assert.ok(lines.every(line => line.length <= 36));
		assert.deepStrictEqual(keywordZoneLines('BOX(1 0.5 2 8 *NARROW)'), ['BOX(1 0.5 2 8 *NARROW)']);
	});

	const text = source(
		srcLine({ 17: 'R', 19: 'GRID' }),
		srcLine({ 45: 'BOX(&GY1 0.150 &GY2 7.520 0.160 +' }),
		srcLine({ 45: '(*COLOR *RGB 95 95 95))' }),
		srcLine({ 45: 'LINE(1 1 2 *HRZ 0.01) TEXT(\'x\')' }),
		srcLine({ 19: 'GY1', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' })
	);
	const recordOf = (content: string) => parseDocument(content).find(el => el.kind === 'record') as PrtfRecord;

	test('a keyword on lines of its own is rewritten whole; a new one goes after the record\'s keywords', async () => {
		const document = await vscode.workspace.openTextDocument({ content: text });
		const record = recordOf(text);
		const [box] = recordShapes(record);
		const edit = new vscode.WorkspaceEdit();
		assert.strictEqual(writeShape(document, edit, record, box, 'BOX(1 0.150 2 7.520 *NARROW)'), undefined);
		assert.strictEqual(writeShape(document, edit, record, undefined, 'LINE(3 0.5 7.5 *HRZ *MEDIUM)'), undefined);
		assert.ok(await vscode.workspace.applyEdit(edit));
		assert.deepStrictEqual(document.getText().split('\n').slice(0, 5), [
			srcLine({ 17: 'R', 19: 'GRID' }),
			srcLine({ 45: 'BOX(1 0.150 2 7.520 *NARROW)' }),
			srcLine({ 45: 'LINE(1 1 2 *HRZ 0.01) TEXT(\'x\')' }),
			srcLine({ 45: 'LINE(3 0.5 7.5 *HRZ *MEDIUM)' }),
			srcLine({ 19: 'GY1', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' })
		]);
	});

	test('one sharing its line is changed or removed in that line; one alone is deleted with its lines', async () => {
		const document = await vscode.workspace.openTextDocument({ content: text });
		const record = recordOf(text);
		const [box, line] = recordShapes(record);
		const edit = new vscode.WorkspaceEdit();
		assert.strictEqual(writeShape(document, edit, record, line, undefined), undefined);
		assert.strictEqual(writeShape(document, edit, record, box, undefined), undefined);
		assert.ok(await vscode.workspace.applyEdit(edit));
		assert.deepStrictEqual(document.getText().split('\n').slice(0, 3), [
			srcLine({ 17: 'R', 19: 'GRID' }),
			srcLine({ 45: 'TEXT(\'x\')' }),
			srcLine({ 19: 'GY1', 30: '    5', 35: 'S', 36: ' 3', 38: 'P' })
		]);
	});
});
