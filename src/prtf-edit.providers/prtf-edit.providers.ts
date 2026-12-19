/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.providers.ts
*/

import * as vscode from 'vscode';
import * as path from 'path';
import {
	PrtfElement,
	PrtfFile,
	PrtfRecord,
	PrtfField,
	PrtfConstant,
	PrtfAttribute,
	PrtfIndicator,
	groupIndicatorsByCondition
} from '../prtf-edit.model/prtf-edit.model';
import { ExtensionState } from '../prtf-edit.states/state';
import { getPendingReferencedFields } from '../prtf-edit.ibmi/prtf-edit.ibmi-integration';

/** What a synthetic (non-parsed) group node organizes — carries enough context (which record,
 * which field/constant by line) for getParent() to reconstruct the chain up to the root without
 * needing a live tree-walk, which VS Code's TreeView.reveal() requires. */
type GroupRole = 'fileAttrs' | 'records' | 'recordAttrs' | 'recordFields' | 'itemIndicators' | 'itemAttrs' | 'leafGroup';

interface GroupNode {
	kind: 'treeGroup';
	role: GroupRole;
	id: string;
	label: string;
	recordName?: string;
	itemLineIndex?: number;
	/** Set only on an individual indicator leaf under an "Indicators" group, so its icon can reflect
	 * ON/OFF state — left undefined for every other group (attrs/fields/records/placeholder). */
	indicatorActive?: boolean;
	children: PrtfNodeSource[];
};

type PrtfNodeSource = PrtfElement | GroupNode;

/**
 * A single tree node, wrapping either a real parsed element (file/record/field/constant/attribute)
 * or a synthetic organizational group. `lineIndex`, when present on the wrapped element, is what
 * lets the extension navigate the source editor to this node on selection. `id` is stable across
 * re-renders (derived from the underlying data, not object identity) so VS Code can match up tree
 * items for `TreeView.reveal()`.
 */
/** Registered in extension.ts to navigate the source editor to the clicked node's line, and bound
 * as every navigable node's `TreeItem.command` below. Binding a command here is also what changes
 * VS Code's default single-click behavior: a collapsible tree item with *no* bound command toggles
 * expand/collapse on a plain label click, in addition to selecting it. With a command bound, VS
 * Code runs it instead and leaves the item's expand state alone — so clicking a record (to select
 * it / show its preview) no longer also forcibly unfolds it. Expanding is still available via the
 * item's own disclosure arrow, or "Expand All". */
export const TREE_NODE_CLICK_COMMAND = 'prtf-edit.internal.treeNodeClicked';

export class PrtfNode extends vscode.TreeItem {
	constructor(
		id: string,
		label: string,
		collapsibleState: vscode.TreeItemCollapsibleState,
		public readonly source: PrtfNodeSource
	) {
		super(label, collapsibleState);
		this.id = id;
		this.iconPath = getIconPath(source);
		// A synthetic group node's contextValue is qualified by its role (e.g. "treeGroup:records")
		// rather than the bare "treeGroup" every group shares — needed so a menu's `when` clause can
		// target one specific group (the "Records" row's own inline "+" icon) without also matching
		// every other group (Attributes, Indicators, ...).
		// A referenced field still pending adds a word, for the inline "Resolve" button; menus for
		// every field match /^field\b/, so it keeps them all.
		this.contextValue = source.kind === 'treeGroup' ? `treeGroup:${source.role}`
			: source.kind === 'field' && source.reference === 'pending' ? 'field referenced-pending'
			: source.kind;
		if (collapsibleState !== vscode.TreeItemCollapsibleState.None && source.kind !== 'treeGroup') {
			this.command = { command: TREE_NODE_CLICK_COMMAND, title: 'Select', arguments: [this] };
		};
	};
};

/**
 * Picks a codicon (VS Code's built-in ThemeIcon set) per node kind, so the tree renders
 * consistently across themes/platforms instead of relying on emoji glyph rendering.
 */
function getIconPath(source: PrtfNodeSource): vscode.ThemeIcon | undefined {
	if (source.kind === 'treeGroup') {
		if (source.indicatorActive !== undefined) {
			return source.indicatorActive
				? new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor('charts.green'))
				: new vscode.ThemeIcon('circle-outline');
		};
		switch (source.role) {
			case 'fileAttrs':
			case 'recordAttrs':
			case 'itemAttrs':
				return new vscode.ThemeIcon('settings-gear');
			case 'itemIndicators':
				return new vscode.ThemeIcon('symbol-boolean');
			case 'recordFields':
				return new vscode.ThemeIcon('list-unordered');
			case 'records':
				return new vscode.ThemeIcon('list-tree');
			default:
				return undefined;
		};
	};
	switch (source.kind) {
		case 'file': return new vscode.ThemeIcon('file-code');
		case 'record': return new vscode.ThemeIcon('window');
		case 'field': return new vscode.ThemeIcon('symbol-field');
		case 'constant': return new vscode.ThemeIcon('symbol-constant');
		case 'attribute': return new vscode.ThemeIcon('settings-gear');
		default: return undefined;
	};
};

/**
 * Tree data provider for the "Definition" view: Records > (Attributes, Fields and Constants) >
 * (Indicators, Attributes) per field/constant. Built directly from the flat element array the
 * parser returns — records/fields/constants are correlated by `recordname`/`lineIndex` rather than
 * mutable global state, so the provider stays a pure function of whatever was last parsed.
 */
export class PrtfTreeProvider implements vscode.TreeDataProvider<PrtfNode> {
	private _onDidChangeTreeData: vscode.EventEmitter<PrtfNode | undefined | void> = new vscode.EventEmitter<PrtfNode | undefined | void>();
	readonly onDidChangeTreeData: vscode.Event<PrtfNode | undefined | void> = this._onDidChangeTreeData.event;

	private hasActiveDocument = false;
	private elements: PrtfElement[] = [];

	setHasActiveDocument(value: boolean) {
		this.hasActiveDocument = value;
		if (!value) {this.elements = [];}
		this.refresh();
		this.updatePendingRefStatusBar();
	};

	setElements(elements: PrtfElement[]) {
		this.elements = elements;
		this.refresh();
		this.updatePendingRefStatusBar();
	};

	/** "N referenced fields pending" in the status bar, clicked to resolve them all; hidden when
	 * there's none, or no printer file. */
	private pendingRefStatusBarItem: vscode.StatusBarItem | undefined;

	private updatePendingRefStatusBar(): void {
		const pending = this.hasActiveDocument ? getPendingReferencedFields(this.elements).length : 0;
		if (pending === 0) {
			this.pendingRefStatusBarItem?.hide();
			return;
		};
		if (!this.pendingRefStatusBarItem) {
			this.pendingRefStatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
			this.pendingRefStatusBarItem.command = 'prtf-edit.resolve-all-referenced-fields';
			this.pendingRefStatusBarItem.tooltip = 'Click to resolve every pending referenced field (from this source, or from the connected IBM i)';
		};
		this.pendingRefStatusBarItem.text = `$(cloud-download) ${pending} referenced field${pending > 1 ? 's' : ''} pending`;
		this.pendingRefStatusBarItem.show();
	};

	/** The flat, last-parsed element list backing the tree — used by the record CodeLens provider
	 * to find every record's line without duplicating the tree's own parsed state. */
	getElements(): PrtfElement[] {
		return this.elements;
	};

	refresh(): void {
		this._onDidChangeTreeData.fire();
	};

	getTreeItem(element: PrtfNode): vscode.TreeItem {
		return element;
	};

	getChildren(element?: PrtfNode): PrtfNode[] {
		if (!element) {return this.getRootChildren();}

		const source = element.source;
		switch (source.kind) {
			case 'treeGroup':
				return this.wrapChildren(source.children);
			case 'file':
				return this.getFileChildren(source);
			case 'record':
				return this.getRecordChildren(source);
			case 'field':
			case 'constant':
				return this.getFieldOrConstantChildren(source);
			default:
				return [];
		};
	};

	/**
	 * Reconstructs a node's parent from its own data alone (record name / owning item), rather
	 * than a live tree-walk — required for `TreeView.reveal()` to work on nodes below the root.
	 */
	getParent(element: PrtfNode): PrtfNode | undefined {
		const source = element.source;

		if (source.kind === 'field' || source.kind === 'constant') {
			const record = this.findRecord(source.recordname);
			return record ? this.recordFieldsGroup(record) : undefined;
		};

		if (source.kind === 'record') {
			return this.recordsRootGroup();
		};

		if (source.kind === 'file') {
			return undefined;
		};

		if (source.kind === 'treeGroup') {
			switch (source.role) {
				case 'records':
					return undefined;
				case 'fileAttrs':
					return this.fileRootNode();
				case 'recordAttrs':
				case 'recordFields': {
					const record = this.findRecord(source.recordName!);
					return record ? recordNode(record) : undefined;
				};
				case 'itemIndicators':
				case 'itemAttrs': {
					const item = this.findFieldOrConstant(source.recordName!, source.itemLineIndex!);
					if (!item) {return undefined;}
					return item.kind === 'field' ? fieldNode(item) : constantNode(item);
				};
				case 'leafGroup':
					return undefined; // Leaf groups (individual indicators) are never revealed directly.
			};
		};

		return undefined;
	};

	/**
	 * Collapses the whole tree down to the list of records: everything is collapsed, then the
	 * "Records" group is opened again, so each record can be clicked straight away. The tree's
	 * built-in "Collapse All" command exists even with its button hidden, which is how it's run here.
	 */
	async collapseToRecords(): Promise<void> {
		const treeView = ExtensionState.treeView as vscode.TreeView<PrtfNode> | undefined;
		if (!treeView) {return;};
		await vscode.commands.executeCommand('workbench.actions.treeView.prtf-edit.schema-view.collapseAll');
		const recordsGroup = this.recordsRootGroup();
		if (recordsGroup.collapsibleState !== vscode.TreeItemCollapsibleState.None) {
			try {
				await treeView.reveal(recordsGroup, { select: false, focus: false, expand: true });
			} catch {
				// Nothing to open (e.g. the tree was refreshed meanwhile)
			};
		};
	};

	/** Builds (without needing it to already be part of a rendered tree) the node for a specific
	 * field/constant, so the preview's click-to-navigate can reveal/select it in this tree too. */
	buildNodeFor(recordName: string, lineIndex: number): PrtfNode | undefined {
		const item = this.findFieldOrConstant(recordName, lineIndex);
		if (!item) {return undefined;}
		return item.kind === 'field' ? fieldNode(item) : constantNode(item);
	};

	private findRecord(recordName: string): PrtfRecord | undefined {
		return this.elements.find((e): e is PrtfRecord => e.kind === 'record' && e.name === recordName);
	};

	private findFieldOrConstant(recordName: string, lineIndex: number): PrtfField | PrtfConstant | undefined {
		return this.elements.find(
			(e): e is PrtfField | PrtfConstant =>
				(e.kind === 'field' || e.kind === 'constant') && e.recordname === recordName && e.lineIndex === lineIndex
		);
	};

	private recordsRootGroup(): PrtfNode {
		const records = this.elements.filter((e): e is PrtfRecord => e.kind === 'record');
		const group: GroupNode = { kind: 'treeGroup', role: 'records', id: 'grp:records', label: `Records (${records.length})`, children: records };
		// Kept as a real (if empty/unexpandable) node even with zero records, rather than a plain
		// placeholder text — it's what now carries the "+" inline icon (see PrtfNode's contextValue),
		// so a brand-new file with no records yet still has something to click to create the first one.
		return wrapGroup(group, records.length > 0 ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
	};

	private recordFieldsGroup(record: PrtfRecord): PrtfNode {
		const fieldsAndConstants = this.fieldsAndConstantsOf(record.name);
		return fieldsAndConstantsGroupNode(record.name, fieldsAndConstants);
	};

	private fieldsAndConstantsOf(recordName: string): (PrtfField | PrtfConstant)[] {
		return this.elements
			.filter((e): e is PrtfField | PrtfConstant => (e.kind === 'field' || e.kind === 'constant') && e.recordname === recordName)
			.sort((a, b) => a.lineIndex - b.lineIndex);
	};

	private getRootChildren(): PrtfNode[] {
		if (!this.hasActiveDocument) {
			return [placeholderNode('Open a PRTF source member')];
		};

		const nodes: PrtfNode[] = [];
		const file = this.fileRootNode();
		if (file) {nodes.push(file);};

		nodes.push(this.recordsRootGroup());

		return nodes;
	};

	/** The "File (...)" root node — a real node (not a synthetic group) wrapping the parser's own
	 * PrtfFile, same shape as recordNode/record, so its "Edit Attributes..." context menu can target
	 * a plain `viewItem == file`. Always Collapsed — it always has exactly one child (the Attributes
	 * group below), whether or not that group itself is empty. */
	private fileRootNode(): PrtfNode | undefined {
		const file = this.elements.find((e): e is PrtfFile => e.kind === 'file');
		if (!file) {return undefined;}
		const document = ExtensionState.lastPrtfDocument;
		const fileName = document ? path.basename(document.fileName) : 'Unknown';
		return fileNode(file, fileName);
	};

	// An empty group (no attributes/indicators/fields) is left out entirely rather than shown as an
	// unexpandable row — the "Records" root group is the one deliberate exception (see its own
	// comment), since it doubles as the "+" button for a brand-new file with no records yet.

	private getFileChildren(file: PrtfFile): PrtfNode[] {
		const attributes = file.attributes ?? [];
		return attributes.length > 0 ? [fileAttrsGroupNode(file)] : [];
	};

	private getRecordChildren(record: PrtfRecord): PrtfNode[] {
		const nodes: PrtfNode[] = [];
		const attributes = record.attributes ?? [];
		if (attributes.length > 0) {nodes.push(recordAttrsGroupNode(record));};
		if (this.fieldsAndConstantsOf(record.name).length > 0) {nodes.push(this.recordFieldsGroup(record));};
		return nodes;
	};

	private getFieldOrConstantChildren(element: PrtfField | PrtfConstant): PrtfNode[] {
		const nodes: PrtfNode[] = [];
		if ((element.indicators?.length ?? 0) > 0) {nodes.push(itemIndicatorsGroupNode(element));};
		if ((element.attributes?.length ?? 0) > 0) {nodes.push(itemAttrsGroupNode(element));};
		return nodes;
	};

	private wrapChildren(children: PrtfNodeSource[]): PrtfNode[] {
		return children.map(child => this.wrapOne(child));
	};

	private wrapOne(source: PrtfNodeSource): PrtfNode {
		if (source.kind === 'treeGroup') {
			const collapsible = source.children.length > 0
				? vscode.TreeItemCollapsibleState.Collapsed
				: vscode.TreeItemCollapsibleState.None;
			return wrapGroup(source, collapsible);
		};
		if (source.kind === 'record') {
			return recordNode(source);
		};
		if (source.kind === 'field') {
			return fieldNode(source);
		};
		if (source.kind === 'constant') {
			return constantNode(source);
		};
		// 'attribute' (leaf, e.g. inside an Attributes group)
		const attr = source as PrtfAttribute;
		return new PrtfNode(`attr:${attr.lineIndex}:${attr.value}`, attr.value, vscode.TreeItemCollapsibleState.None, attr);
	};
};

function wrapGroup(group: GroupNode, collapsibleState: vscode.TreeItemCollapsibleState): PrtfNode {
	return new PrtfNode(group.id, group.label, collapsibleState, group);
};

function placeholderNode(message: string): PrtfNode {
	return new PrtfNode('placeholder', message, vscode.TreeItemCollapsibleState.None, { kind: 'treeGroup', role: 'leafGroup', id: 'placeholder', label: message, children: [] });
};

function fileNode(file: PrtfFile, fileName: string): PrtfNode {
	return new PrtfNode('file', `File (${fileName})`, vscode.TreeItemCollapsibleState.Collapsed, file);
};

function fileAttrsGroupNode(file: PrtfFile): PrtfNode {
	const attributes = file.attributes ?? [];
	const group: GroupNode = {
		kind: 'treeGroup', role: 'fileAttrs', id: 'grp:file:attrs',
		label: `Attributes (${attributes.length})`, children: attributes
	};
	return wrapGroup(group, attributes.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
};

function recordNode(record: PrtfRecord): PrtfNode {
	return new PrtfNode(`rec:${record.name}`, record.name, vscode.TreeItemCollapsibleState.Collapsed, record);
};

function fieldNode(field: PrtfField): PrtfNode {
	const collapsible = (field.indicators?.length ?? 0) > 0 || (field.attributes?.length ?? 0) > 0
		? vscode.TreeItemCollapsibleState.Collapsed
		: vscode.TreeItemCollapsibleState.None;
	const node = new PrtfNode(`fld:${field.recordname}:${field.lineIndex}`, field.name, collapsible, field);
	node.description = describePrtfField(field);
	node.tooltip = [referenceTooltip(field), indicatorTooltip(field.indicators)].filter(Boolean).join('\n') || undefined;
	return node;
};

function constantNode(constant: PrtfConstant): PrtfNode {
	const collapsible = (constant.indicators?.length ?? 0) > 0 || (constant.attributes?.length ?? 0) > 0
		? vscode.TreeItemCollapsibleState.Collapsed
		: vscode.TreeItemCollapsibleState.None;
	const node = new PrtfNode(`cst:${constant.recordname}:${constant.lineIndex}`, constant.name, collapsible, constant);
	node.description = describePrtfConstant(constant);
	node.tooltip = indicatorTooltip(constant.indicators);
	return node;
};

function recordAttrsGroupNode(record: PrtfRecord): PrtfNode {
	const attributes = record.attributes ?? [];
	const group: GroupNode = {
		kind: 'treeGroup', role: 'recordAttrs', id: `grp:rec:${record.name}:attrs`,
		label: `Attributes (${attributes.length})`, recordName: record.name, children: attributes
	};
	return wrapGroup(group, attributes.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
};

function fieldsAndConstantsGroupNode(recordName: string, fieldsAndConstants: (PrtfField | PrtfConstant)[]): PrtfNode {
	const group: GroupNode = {
		kind: 'treeGroup', role: 'recordFields', id: `grp:rec:${recordName}:fields`,
		label: `Fields and Constants (${fieldsAndConstants.length})`, recordName, children: fieldsAndConstants
	};
	return wrapGroup(group, fieldsAndConstants.length > 0 ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
};

function itemAttrsGroupNode(item: PrtfField | PrtfConstant): PrtfNode {
	const attributes = item.attributes ?? [];
	const group: GroupNode = {
		kind: 'treeGroup', role: 'itemAttrs', id: `grp:item:${item.recordname}:${item.lineIndex}:attrs`,
		label: `Attributes (${attributes.length})`, recordName: item.recordname, itemLineIndex: item.lineIndex, children: attributes
	};
	return wrapGroup(group, attributes.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
};

function itemIndicatorsGroupNode(item: PrtfField | PrtfConstant): PrtfNode {
	const list = item.indicators ?? [];
	const group: GroupNode = {
		kind: 'treeGroup', role: 'itemIndicators', id: `grp:item:${item.recordname}:${item.lineIndex}:ind`,
		label: `Indicators (${list.length})`, recordName: item.recordname, itemLineIndex: item.lineIndex,
		children: list.map((ind, i): GroupNode => ({
			kind: 'treeGroup', role: 'leafGroup', id: `grp:item:${item.recordname}:${item.lineIndex}:ind:${i}`,
			label: `${String(ind.number).padStart(2, '0')}: ${ind.active ? 'ON' : 'OFF'}`, indicatorActive: ind.active, children: []
		}))
	};
	return wrapGroup(group, list.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
};

/**
 * The POSITION(...) keyword placing a field or constant (AFPDS), as written, when it has one: it
 * then has no Line/Position of its own.
 */
function positionKeyword(attributes: PrtfAttribute[] | undefined): string | undefined {
	for (const attribute of attributes ?? []) {
		const match = attribute.value.match(/(?:^|\s)(POSITION\([^)]*\))/i);
		if (match) {return match[1];};
	};
	return undefined;
};

/** e.g. "(30)A [2,26]" — length/decimals, type, [row,col] (or its POSITION). Flags P (program-to-system) fields. */
function describePrtfField(field: PrtfField): string {
	const size = field.decimals ? `(${field.length},${field.decimals})` : `(${field.length})`;
	const afpPosition = positionKeyword(field.attributes);
	const position = afpPosition ? ` ${afpPosition}`
		: field.row !== undefined && field.column !== undefined ? ` [${field.row},${field.column}]` : '';
	const flags = [
		field.programToSystem ? 'P2S' : undefined,
		field.reference === 'pending' ? 'Ref, not resolved' : field.referenced ? 'Ref' : undefined
	].filter(Boolean);
	const flagText = flags.length > 0 ? ` (${flags.join(', ')})` : '';
	return `${size}${field.type ?? ''}${position}${flagText}`;
};

/** Where a referenced field's definition comes from, for its tooltip. */
function referenceTooltip(field: PrtfField): string | undefined {
	if (!field.referenced) {return undefined;};
	const target = field.refTarget;
	const file = target?.file ? ` in ${target.library ? target.library + '/' : ''}${target.file}` : '';
	const refersTo = `Refers to ${target?.fieldName ?? field.name}${file}`;
	return field.reference === 'pending' ? `${refersTo} — not resolved: its length isn't known yet`
		: field.reference === 'defined' ? `${refersTo} — defined in this source`
		: `${refersTo} — resolved`;
};

/** e.g. "[2,50]" — [row,col], or its POSITION(...). */
function describePrtfConstant(constant: PrtfConstant): string {
	return positionKeyword(constant.attributes) ?? `[${constant.row},${constant.column}]`;
};

/** Compact "51 AND NOT 61 AND 53  OR  52" form for a field/constant/attribute's tooltip. */
function indicatorTooltip(indicators: PrtfIndicator[] | undefined): string | undefined {
	if (!indicators || indicators.length === 0) {return undefined;}
	const groups = groupIndicatorsByCondition(indicators);
	const groupText = groups.map(group =>
		group.map(ind => `${ind.active ? '' : 'NOT '}${ind.number}`).join(' AND ')
	).join('  OR  ');
	return `Active when: ${groupText}`;
};

/**
 * Reveals and selects a field/constant in the "Definition" tree — used to keep the preview's
 * click-to-navigate in sync with the tree, same as it already is with the source editor.
 * Deliberately expands whatever collapsed ancestors stand between the root and the target —
 * selecting a specific element is expected to show where it lives. A no-op if the tree/provider
 * aren't available yet or the target can't be found.
 */
export function revealInTree(recordName: string, lineIndex: number): void {
	const treeProvider = ExtensionState.treeProvider as PrtfTreeProvider | undefined;
	const treeView = ExtensionState.treeView as vscode.TreeView<PrtfNode> | undefined;
	if (!treeProvider || !treeView) {return;}

	const node = treeProvider.buildNodeFor(recordName, lineIndex);
	if (!node) {return;}

	treeView.reveal(node, { select: true, focus: false, expand: true }).then(undefined, () => {
		// Reveal can reject if the tree hasn't finished (re)rendering yet after a fast series of
		// clicks — harmless to ignore, the next selection/refresh will settle it.
	});
};
