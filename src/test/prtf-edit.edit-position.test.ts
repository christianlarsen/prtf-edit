import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseDocument } from '../prtf-edit.parser/prtf-edit.parser';
import { PrtfConstant, PrtfField } from '../prtf-edit.model/prtf-edit.model';
import { applyOrInsertKeyword } from '../prtf-edit.commands/prtf-edit.edit-attributes';
import { parsePositionInput, currentPositionArgs, POSITION_PATTERN } from '../prtf-edit.commands/prtf-edit.edit-position';
import { srcLine, source, useDefaultSettings } from './prtf-edit.test-helpers';

suite('Edit POSITION', () => {
	let restore: () => void;
	suiteSetup(() => { restore = useDefaultSettings(); });
	suiteTeardown(() => restore());

	test('two measures in the file\'s unit, or program fields', () => {
		assert.deepStrictEqual(parsePositionInput('1.130 0.210', '*INCH'), { keyword: 'POSITION(1.130 0.210)' });
		assert.deepStrictEqual(parsePositionInput(' &ty1   3,5 ', '*INCH'), { keyword: 'POSITION(&TY1 3.5)' });
		assert.deepStrictEqual(parsePositionInput('50 2', '*CM'), { keyword: 'POSITION(50 2)' });
	});

	test('anything else is refused, with why', () => {
		for (const input of ['1.5', '1 2 3', '23 1', 'a 1', '-1 2', '&1FIELD 2', '&TOOLONGNAME1 2']) {
			assert.ok('error' in parsePositionInput(input, '*INCH'), input);
		};
		assert.ok('error' in parsePositionInput('58 1', '*CM'));
	});

	test('it is rewritten in its place, other keywords on its line kept', async () => {
		const text = source(
			srcLine({ 17: 'R', 19: 'HEAD' }),
			srcLine({ 19: '*NONE' }),
			srcLine({ 45: "'Total'" }),
			srcLine({ 45: 'POSITION(&TY1 0.210) FONT(2305)' }),
			srcLine({ 19: 'NAME', 30: '   20', 35: 'A', 38: 'O' }),
			srcLine({ 45: 'POSITION(1.0 0.5)' })
		);
		const document = await vscode.workspace.openTextDocument({ content: text });
		const elements = parseDocument(text);
		const constant = elements.find(el => el.kind === 'constant') as PrtfConstant;
		const field = elements.find(el => el.kind === 'field' && el.name === 'NAME') as PrtfField;
		assert.strictEqual(currentPositionArgs(constant), '&TY1 0.210');
		assert.strictEqual(currentPositionArgs(field), '1.0 0.5');

		const edit = new vscode.WorkspaceEdit();
		applyOrInsertKeyword(document, edit, constant, POSITION_PATTERN, 'POSITION(1.250 0.300)');
		applyOrInsertKeyword(document, edit, field, POSITION_PATTERN, 'POSITION(&ROWY 0.5)');
		assert.ok(await vscode.workspace.applyEdit(edit));
		assert.strictEqual(document.lineAt(3).text, srcLine({ 45: 'POSITION(1.250 0.300) FONT(2305)' }));
		assert.strictEqual(document.lineAt(5).text, srcLine({ 45: 'POSITION(&ROWY 0.5)' }));
	});
});
