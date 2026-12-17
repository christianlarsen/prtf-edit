/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.resolve-referenced-field.ts
*/

import * as vscode from 'vscode';
import { PrtfNode } from '../prtf-edit.providers/prtf-edit.providers';
import { PrtfField } from '../prtf-edit.model/prtf-edit.model';
import { ExtensionState } from '../prtf-edit.states/state';
import { resolveReferencedField, getPendingReferencedFields } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';
import { refreshStructure } from '../prtf-edit.listeners/listeners';

/**
 * Resolves one referenced field, reporting a failure as a message instead of throwing.
 * @param document - The printer file source
 * @param field - The referenced field to resolve
 * @returns An error message on failure, or undefined on success
 */
async function resolveOneField(document: vscode.TextDocument, field: PrtfField): Promise<string | undefined> {
	try {
		await resolveReferencedField(document.uri.toString(), field, ExtensionState.lastPrtfElements);
		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : `Could not resolve field '${field.name}'.`;
	};
};

/**
 * Resolves one referenced field (the tree's inline button on a pending one) and parses the source
 * again: a field/constant positioned "+n" after it moves now that its real length is known.
 * @param node - The tree node of the referenced field
 */
async function handleResolveReferencedField(node: PrtfNode): Promise<void> {
	const field = node?.source;
	const document = ExtensionState.lastPrtfDocument;
	if (!document || field?.kind !== 'field' || !field.referenced) {
		return;
	};

	await vscode.window.withProgress(
		{ location: vscode.ProgressLocation.Window, title: `Resolving ${field.name}...` },
		async () => {
			const error = await resolveOneField(document, field);
			refreshStructure(document);
			if (error) {
				vscode.window.showErrorMessage(error);
			};
		}
	);
};

/**
 * Resolves every pending referenced field of the source, one at a time (one may refer to another
 * resolved before it, with *SRC), then parses the source again once. Reports a summary rather
 * than one message per field.
 */
async function handleResolveAllReferencedFields(): Promise<void> {
	const document = ExtensionState.lastPrtfDocument;
	if (!document) {
		return;
	};

	const pendingFields = getPendingReferencedFields(ExtensionState.lastPrtfElements);
	if (pendingFields.length === 0) {
		vscode.window.showInformationMessage('No pending referenced fields to resolve.');
		return;
	};

	const errors: string[] = [];
	await vscode.window.withProgress(
		{ location: vscode.ProgressLocation.Notification, title: 'Resolving referenced fields...', cancellable: false },
		async (progress) => {
			for (const field of pendingFields) {
				progress.report({ message: field.name });
				const error = await resolveOneField(document, field);
				if (error) {
					errors.push(error);
				};
				// A field resolved from this source (*SRC) may be what the next one refers to
				refreshStructure(document);
			};
		}
	);

	const resolvedCount = pendingFields.length - errors.length;
	if (errors.length === 0) {
		vscode.window.showInformationMessage(`Resolved ${resolvedCount} referenced field${resolvedCount === 1 ? '' : 's'}.`);
	} else {
		vscode.window.showWarningMessage(`Resolved ${resolvedCount} of ${pendingFields.length} referenced field(s). ${errors.length} failed: ${errors.join(' ')}`);
	};
};

export function registerResolveReferencedFieldCommands(context: vscode.ExtensionContext): void {
	context.subscriptions.push(
		vscode.commands.registerCommand('prtf-edit.resolve-referenced-field', handleResolveReferencedField),
		vscode.commands.registerCommand('prtf-edit.resolve-all-referenced-fields', handleResolveAllReferencedFields)
	);
};
