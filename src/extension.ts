/*
	Christian Larsen, 2026
	"PRTF structure"
	extension.ts
*/

import * as vscode from 'vscode';
import { PrtfNode, PrtfTreeProvider, TREE_NODE_CLICK_COMMAND } from './prtf-edit.providers/prtf-edit.providers';
import { PrtfRecordCodeLensProvider } from './prtf-edit.providers/prtf-edit.record-codelens-provider';
import { ExtensionState } from './prtf-edit.states/state';
import { initializeDocumentListeners } from './prtf-edit.listeners/listeners';
import { registerPreviewRecordCommand } from './prtf-edit.commands/prtf-edit.preview-record';
import { registerEditAttributesCommand } from './prtf-edit.commands/prtf-edit.edit-attributes';
import { registerEditIndicatorsCommand } from './prtf-edit.commands/prtf-edit.edit-indicators';
import { registerRecordCrudCommands } from './prtf-edit.commands/prtf-edit.record-crud';
import { registerCopyElementCommand } from './prtf-edit.commands/prtf-edit.copy-element';
import { registerDeleteElementCommand } from './prtf-edit.commands/prtf-edit.delete-element';
import { registerRenameCommands } from './prtf-edit.commands/prtf-edit.rename-element';
import { registerEditFieldCommand } from './prtf-edit.commands/prtf-edit.edit-field';
import { registerEditConstantTextCommand } from './prtf-edit.commands/prtf-edit.edit-constant-text';
import { registerFillConstantCommand } from './prtf-edit.commands/prtf-edit.fill-constant';
import { registerEditRecordSpacingCommand } from './prtf-edit.commands/prtf-edit.edit-spacing';
import { registerConfigurePreviewCommand } from './prtf-edit.commands/prtf-edit.configure-preview';
import { revealLine } from './prtf-edit.utils/prtf-edit.navigation';
import { RecordPreviewPanel } from './prtf-edit.webview/prtf-edit.record-preview-panel';
import { registerResolveReferencedFieldCommands } from './prtf-edit.commands/prtf-edit.resolve-referenced-field';
import { setReferencedFieldResolver } from './prtf-edit.parser/prtf-edit.parser';
import { getResolvedRef } from './prtf-edit.ibmi/prtf-edit.ibmi-integration';

// Activate extension
export function activate(context: vscode.ExtensionContext) {

	// Needed before anything else runs — the Configuration panel's decimal/date-format settings
	// (and any other future globalState-backed setting) read this on every access.
	ExtensionState.context = context;

	// A referenced field the user has resolved gets its type/length/decimals from the cache, every
	// time the source is parsed (see setReferencedFieldResolver).
	setReferencedFieldResolver((recordName, fieldName, overrides) => {
		const document = ExtensionState.lastPrtfDocument;
		return document ? getResolvedRef(document.uri.toString(), recordName, fieldName, overrides) : undefined;
	});

	// Create the tree data provider
	const treeProvider = new PrtfTreeProvider();

	// Create the TreeView and register it
	// No built-in "Collapse All" button: it would collapse "Records" too. "Collapse to Records"
	// (PrtfTreeProvider.collapseToRecords) leaves the records listed.
	const treeView = vscode.window.createTreeView('prtf-edit.schema-view', {
		treeDataProvider: treeProvider
	});
	context.subscriptions.push(
		vscode.commands.registerCommand('prtf-edit.collapse-tree', () => treeProvider.collapseToRecords())
	);

	// If the preview is open, clicking a node points it at the corresponding line too — the one and
	// only other place besides a click inside the preview itself that changes what the preview
	// shows; it deliberately does *not* follow the source cursor around on its own (see
	// listeners.ts). Source-editor navigation itself is handled by TREE_NODE_CLICK_COMMAND below,
	// not here, so it also runs when clicking a node whose selection doesn't change (e.g.
	// re-clicking the already-selected one).
	context.subscriptions.push(
		treeView.onDidChangeSelection(event => {
			const node = event.selection[0] as PrtfNode | undefined;
			const lineIndex = (node?.source as { lineIndex?: number } | undefined)?.lineIndex;
			if (typeof lineIndex === 'number') {
				RecordPreviewPanel.syncToLine(ExtensionState.lastPrtfElements, lineIndex);
			};
		})
	);

	// Bound as every navigable node's TreeItem.command (see its own comment): navigates the source
	// editor to that node's line. Binding a real command here — rather than leaving navigation to
	// onDidChangeSelection alone — is also what stops VS Code's default single-click expand/collapse
	// toggle from firing alongside selection.
	context.subscriptions.push(
		vscode.commands.registerCommand(TREE_NODE_CLICK_COMMAND, (node: PrtfNode) => {
			const lineIndex = (node?.source as { lineIndex?: number } | undefined)?.lineIndex;
			if (typeof lineIndex === 'number') {
				revealLine(lineIndex);
			};
		})
	);

	// Store references in the global state
	ExtensionState.treeProvider = treeProvider;
	ExtensionState.treeView = treeView;
	ExtensionState.diagnosticCollection = vscode.languages.createDiagnosticCollection('prtf-edit');

	// Add treeView and diagnostics to subscriptions for proper disposal
	context.subscriptions.push(treeView, ExtensionState.diagnosticCollection);

	// "Preview (PRTF-edit)" CodeLens above each record, so it opens this extension's own preview
	// instead of (or alongside) another extension's "Preview" CodeLens on the same line.
	context.subscriptions.push(
		vscode.languages.registerCodeLensProvider({ language: 'dds.prtf' }, new PrtfRecordCodeLensProvider(treeProvider))
	);

	registerPreviewRecordCommand(context);
	registerEditAttributesCommand(context);
	registerEditIndicatorsCommand(context);
	registerRecordCrudCommands(context);
	registerCopyElementCommand(context);
	registerDeleteElementCommand(context);
	registerRenameCommands(context);
	registerEditConstantTextCommand(context);
	registerEditFieldCommand(context);
	registerFillConstantCommand(context);
	registerEditRecordSpacingCommand(context);
	registerConfigurePreviewCommand(context);
	registerResolveReferencedFieldCommands(context);
	initializeDocumentListeners(context, treeProvider);
};

export function deactivate() {
	ExtensionState.clearTimeout();
};
