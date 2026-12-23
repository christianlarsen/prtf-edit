/*
	Christian Larsen, 2026
	"PRTF structure"
	prtf-edit.preview.js
*/

// Page-layout preview webview script. Loaded once by RecordPreviewPanel.getHtml()
// (prtf-edit.record-preview-panel.ts); everything the page shows afterwards arrives in 'render'
// messages (see applyRender), so the page itself is never reloaded.
/* global acquireVsCodeApi */

const vscode = acquireVsCodeApi();

// ---- What the last 'render' said (see applyRender) ----
let PAGE_ROWS = 66;
let PAGE_COLS = 132;
let OVERLAY_START_ROW = null;
let showFieldKeywords = true;
let recordNames = [];
let fitToScreenActive = false;
let zoomActive = false;
let zoomPercent = 100;
let currentHighlightLine = null;
/** The record/sequence the page shows: when it changes, the page starts again from the top. */
let lastScrollScope = null;

const page = document.getElementById('page');
const pageScaleBox = document.getElementById('pageScaleBox');
const scrollView = document.querySelector('.page-wrapper');
const afpdsWarning = document.getElementById('afpdsWarning');
const fileRow = document.getElementById('fileRow');
const recordGutter = document.getElementById('recordGutter');

// ---- Toolbar row 1: Focus, Fit to Screen, Zoom, Configuration ----
const focusModeBtn = document.getElementById('focusModeBtn');
const fitScreenBtn = document.getElementById('fitScreenBtn');
const zoomInput = document.getElementById('zoomInput');
const configBtn = document.getElementById('configBtn');
const pendingRefsBtn = document.getElementById('pendingRefsBtn');
const programValuesBtn = document.getElementById('programValuesBtn');
const info = document.getElementById('info');

focusModeBtn.addEventListener('click', () => {
	vscode.postMessage({ type: 'toggleFocusMode' });
});
document.getElementById('rulerBtn').addEventListener('click', () => {
	vscode.postMessage({ type: 'toggleRuler' });
});
fitScreenBtn.addEventListener('click', () => {
	vscode.postMessage({ type: 'toggleFitToScreen' });
});
// 'change' (Enter, blur, or the spinner arrows) rather than 'input', so typing "8" on the
// way to "80" doesn't rescale the page at every keystroke.
zoomInput.addEventListener('change', () => {
	const typed = Number(zoomInput.value);
	// Anything invalid (empty, non-numeric) reverts to the last good value; otherwise snap
	// to the nearest multiple of 5 within 5–200.
	const percent = zoomInput.value.trim() === '' || !Number.isFinite(typed)
		? zoomPercent
		: Math.max(5, Math.min(200, Math.round(typed / 5) * 5));
	zoomInput.value = percent;
	fitToScreenActive = false;
	zoomActive = true;
	zoomPercent = percent;
	fitScreenBtn.classList.remove('active');
	applyFitToScreen();
	vscode.postMessage({ type: 'setZoom', percent });
});
configBtn.addEventListener('click', () => {
	vscode.postMessage({ type: 'openConfiguration' });
});
pendingRefsBtn.addEventListener('click', () => {
	vscode.postMessage({ type: 'resolveAllReferencedFields' });
});
programValuesBtn.addEventListener('click', () => {
	vscode.postMessage({ type: 'openProgramValues' });
});

// ---- Toolbar row 2: page setup, overlay ----
const pageSetupBtn = document.getElementById('pageSetupBtn');
const pageSetupSummary = document.getElementById('pageSetupSummary');
const overlaySelect = document.getElementById('overlaySelect');
const overlayRepeatToggle = document.getElementById('overlayRepeatToggle');

overlayRepeatToggle.addEventListener('change', e => {
	vscode.postMessage({ type: 'setOverlayRepeat', enabled: e.target.checked });
});
overlaySelect.addEventListener('change', e => {
	vscode.postMessage({ type: 'setOverlay', recordName: e.target.value || null });
	overlayRepeatToggle.disabled = !e.target.value;
});

/** One line for the toolbar: e.g. "*SCS · 66 x 132 · Overflow 60 · 6 LPI · 10 CPI · *INCH". */
function pageSetupText(setup) {
	return setup.devtype + ' · ' + setup.rows + ' x ' + setup.cols + ' · Overflow ' + setup.overflow
		+ ' · ' + setup.lpi + ' LPI · ' + setup.cpi + ' CPI · ' + setup.uom;
};

pageSetupBtn.addEventListener('click', () => {
	vscode.postMessage({ type: 'openPageSetup' });
});

// ---- Indicators ----
const indicatorsLabel = document.getElementById('indicatorsLabel');
const indicatorsToggle = document.getElementById('indicatorsToggle');
const indicatorRow = document.getElementById('toolbarRow5');
const indicatorList = document.getElementById('indicatorList');

indicatorsToggle.addEventListener('change', e => {
	vscode.postMessage({ type: 'setIndicatorsEnabled', enabled: e.target.checked });
});
// The buttons are made again on every render: one listener on their container serves them all.
indicatorList.addEventListener('click', e => {
	const btn = e.target.closest('.indicator-btn');
	if (btn) {
		vscode.postMessage({ type: 'toggleIndicator', number: Number(btn.dataset.indicator) });
	};
});

// ---- Toolbar row 3: add, ruler, and what acts on the selection ----
const addConstantBtn = document.getElementById('addConstantBtn');
const addFieldBtn = document.getElementById('addFieldBtn');
const rulerBtn = document.getElementById('rulerBtn');
const actionsBtn = document.getElementById('actionsBtn');
const selectionLabel = document.getElementById('selectionLabel');

function refreshSelectionButtonsState() {
	// Nothing on the page is editable while composing a sequence
	actionsBtn.disabled = composeToggle.checked;
};
// What can be done with the selected field/constant or, with nothing selected, with the record
actionsBtn.addEventListener('click', () => {
	const hasSelection = currentHighlightLine !== null && currentHighlightLine !== undefined;
	vscode.postMessage(hasSelection ? { type: 'actionsMenu', lineIndex: currentHighlightLine } : { type: 'actionsMenu' });
});

// The file's and the record's keyword buttons beside the page, made again on every render.
document.querySelector('.pf-page-flex-row').addEventListener('click', e => {
	const btn = e.target.closest('button');
	if (!btn) {return;};
	if (btn.dataset.recordSpacing) {
		vscode.postMessage({ type: 'editRecordSpacing', keyword: btn.dataset.recordSpacing });
	} else if (btn.dataset.recordAttr) {
		vscode.postMessage({ type: 'editRecordAttributes', kind: btn.dataset.recordAttr });
	} else if (btn.dataset.fileSpacing) {
		vscode.postMessage({ type: 'editFileSpacing', keyword: btn.dataset.fileSpacing });
	};
});

// ---- "Compose sequence": several record formats (each with a repeat count) on one page
// instead of a single one — see collectComposedPageItems ----
const composeToggle = document.getElementById('composeToggle');
const overlayLabel = document.getElementById('overlayLabel');
const sequenceBar = document.getElementById('sequenceBar');
const sequenceRows = document.getElementById('sequenceRows');
const addSequenceRowBtn = document.getElementById('addSequenceRowBtn');

function makeSequenceRow(recordName, repeat, repeatOnPageBreak) {
	const row = document.createElement('span');
	row.className = 'seq-row';
	const select = document.createElement('select');
	recordNames.forEach(name => {
		const option = document.createElement('option');
		option.value = name;
		option.textContent = name;
		select.appendChild(option);
	});
	if (recordName) {select.value = recordName;};
	const timesLabel = document.createTextNode(' × ');
	const repeatInput = document.createElement('input');
	repeatInput.type = 'number';
	repeatInput.min = '1';
	repeatInput.value = String(repeat || 1);
	const headerLabel = document.createElement('label');
	headerLabel.title = 'Repeat this record\'s content at the top of every later page (e.g. a page header)';
	const headerCheckbox = document.createElement('input');
	headerCheckbox.type = 'checkbox';
	headerCheckbox.checked = Boolean(repeatOnPageBreak);
	headerLabel.appendChild(headerCheckbox);
	headerLabel.appendChild(document.createTextNode(' repeat per page'));
	const removeBtn = document.createElement('button');
	removeBtn.type = 'button';
	removeBtn.textContent = '×';
	removeBtn.title = 'Remove this row';
	row.appendChild(select);
	row.appendChild(timesLabel);
	row.appendChild(repeatInput);
	row.appendChild(headerLabel);
	row.appendChild(removeBtn);
	select.addEventListener('change', postSequence);
	repeatInput.addEventListener('change', postSequence);
	headerCheckbox.addEventListener('change', postSequence);
	removeBtn.addEventListener('click', () => { row.remove(); postSequence(); });
	return row;
};

function readSequence() {
	return Array.from(sequenceRows.querySelectorAll('.seq-row')).map(row => ({
		recordName: row.querySelector('select').value,
		repeat: Number(row.querySelector('input[type=number]').value) || 1,
		repeatOnPageBreak: row.querySelector('input[type=checkbox]').checked
	}));
};

function postSequence() {
	vscode.postMessage({ type: 'setSequence', items: readSequence() });
};

/** Makes the sequence rows again from `sequence` (one row ready to use when there's none), but
 * only when they show something else: a render that changed nothing in them leaves them alone,
 * so a row being edited keeps its place. */
function fillSequenceRows(sequence, namesChanged) {
	const shown = readSequence();
	if (!namesChanged && (sequence.length > 0
		? JSON.stringify(shown) === JSON.stringify(sequence)
		: shown.length === 1)) {
		return;
	};
	sequenceRows.innerHTML = '';
	if (sequence.length > 0) {
		sequence.forEach(it => sequenceRows.appendChild(makeSequenceRow(it.recordName, it.repeat, it.repeatOnPageBreak)));
	} else {
		sequenceRows.appendChild(makeSequenceRow('', 1, false));
	};
};

addSequenceRowBtn.addEventListener('click', () => {
	sequenceRows.appendChild(makeSequenceRow('', 1, false));
	postSequence();
});

function setComposeMode(active) {
	overlayLabel.style.display = active ? 'none' : '';
	sequenceBar.classList.toggle('visible', active);
	addConstantBtn.disabled = active;
	addFieldBtn.disabled = active;
	refreshSelectionButtonsState();
};

composeToggle.addEventListener('change', () => {
	setComposeMode(composeToggle.checked);
	if (!composeToggle.checked) {
		vscode.postMessage({ type: 'setSequence', items: [] });
	} else {
		postSequence();
	};
});

// ---- The page: measuring, placing, selecting, dragging ----
let dragState = null;

function measure() {
	const firstLine = page.querySelector('.pf-line');
	const pageRect = page.getBoundingClientRect();
	const lineRect = firstLine.getBoundingClientRect();
	const probe = document.createElement('span');
	probe.style.visibility = 'hidden';
	probe.textContent = 'M'.repeat(50);
	// Prepended, not appended: lineRect.left is the .pf-line box's own edge, which sits
	// *before* its left padding — using that as padLeft under-measured the real text-start
	// x by exactly that padding, systematically shifting every computed column to the
	// right of where the mouse actually was. Measuring the probe's own rendered position
	// (with nothing ahead of it in the line) gives the true text-start x regardless of
	// whatever padding/border .pf-line has, without having to know or hardcode it.
	firstLine.insertBefore(probe, firstLine.firstChild);
	const probeRect = probe.getBoundingClientRect();
	const charWidth = probeRect.width / 50;
	const padLeft = probeRect.left - pageRect.left;
	probe.remove();
	return {
		pageRect,
		rowHeight: lineRect.height,
		charWidth,
		padLeft,
		padTop: lineRect.top - pageRect.top
	};
};

function cellFromEvent(e, dragState) {
	const metrics = dragState.metrics;
	// Subtract the grab offset (where within the item you actually clicked) before mapping
	// to a cell, so the item's start lands the same distance from the cursor throughout the
	// drag as it was at mousedown — otherwise the item jumps to put its first character
	// under the cursor the instant you move it.
	const adjX = e.clientX - dragState.grabOffsetX;
	const adjY = e.clientY - dragState.grabOffsetY;
	const col = Math.round((adjX - metrics.pageRect.left - metrics.padLeft) / metrics.charWidth) + 1;
	const row = Math.floor((adjY - metrics.pageRect.top - metrics.padTop) / metrics.rowHeight) + 1;
	return {
		row: Math.max(1, Math.min(PAGE_ROWS, row)),
		col: Math.max(1, Math.min(PAGE_COLS, col))
	};
};

// "Placing" mode: click a toolbar button, then click a point on the page to add a new item
// there. Only one kind can be armed at a time; the active button toggles off on a second
// click, and arming one disarms the other.
let placingKind = null;

function setPlacingKind(kind) {
	placingKind = kind;
	addConstantBtn.classList.toggle('active', placingKind === 'constant');
	addFieldBtn.classList.toggle('active', placingKind === 'field');
	page.style.cursor = placingKind ? 'crosshair' : '';
	page.title = placingKind ? ('Click a point on the page to place the new ' + placingKind) : '';
};

addConstantBtn.addEventListener('click', () => {
	setPlacingKind(placingKind === 'constant' ? null : 'constant');
});
addFieldBtn.addEventListener('click', () => {
	setPlacingKind(placingKind === 'field' ? null : 'field');
});

page.addEventListener('mousedown', e => {
	if (e.button !== 0) {return;}; // Left-click only — right-click opens the spacing menu instead.
	if (placingKind) {
		const metrics = measure();
		const col = Math.round((e.clientX - metrics.pageRect.left - metrics.padLeft) / metrics.charWidth) + 1;
		const row = Math.floor((e.clientY - metrics.pageRect.top - metrics.padTop) / metrics.rowHeight) + 1;
		if (row >= 1 && row <= PAGE_ROWS && col >= 1 && col <= PAGE_COLS) {
			vscode.postMessage({ type: placingKind === 'field' ? 'addFieldAt' : 'addConstantAt', row, col });
		};
		setPlacingKind(null);
		e.preventDefault();
		return;
	};
	// A BOX or LINE, or the box of an image, page segment or overlay: shows its keyword in the
	// source (it isn't dragged)
	const shape = e.target.closest('.pf-afp-shape, .pf-afp-resource');
	if (shape) {
		vscode.postMessage({ type: 'gotoLine', lineIndex: Number(shape.dataset.shapeLine) });
		e.preventDefault();
		return;
	};
	const el = e.target.closest('[data-line]');
	if (!el) {
		// Clicked blank space on the page — deselect whatever was highlighted.
		applyHighlight(null);
		vscode.postMessage({ type: 'deselect' });
		return;
	};
	const rect = el.getBoundingClientRect();
	const metrics = measure();
	dragState = {
		lineIndex: Number(el.dataset.line),
		startX: e.clientX,
		startY: e.clientY,
		moved: false,
		// Nothing is draggable at all while composing a sequence (a rewritten line
		// wouldn't map cleanly onto a single repeated occurrence) — never let this drag
		// transition into a move, just a click-to-navigate.
		// So is one placed with POSITION (AFPDS): it has no Line/Position to rewrite.
		locked: composeToggle.checked || el.dataset.fixed === '1',
		// A flow-positioned item (SPACEB/SPACEA/SKIPB/SKIPA) has no Line entry to rewrite —
		// the server adjusts its own SPACEB instead when this is set (see moveElement).
		flow: el.dataset.flow === '1',
		// Two or more items sharing this exact cell (see buildStackGrid/pf-stacked) — a
		// plain click (not a drag) below cycles to the next one in this list instead of
		// just reselecting whichever is currently on top, if that's already selected.
		stack: el.dataset.stack ? el.dataset.stack.split(',').map(Number) : null,
		width: el.textContent.length,
		grabOffsetX: e.clientX - rect.left,
		grabOffsetY: e.clientY - rect.top,
		metrics
	};
	e.preventDefault();
});

// Double-click anywhere from the row the overlaid record starts on, down to the bottom of
// the page — even on empty space — switches to it. A double-click on one of the active
// record's own items is left alone (that's just selecting/editing it).
page.addEventListener('dblclick', e => {
	if (composeToggle.checked || OVERLAY_START_ROW === null) {return;};
	if (e.target.closest('[data-line]')) {return;};
	const metrics = measure();
	const row = Math.floor((e.clientY - metrics.pageRect.top - metrics.padTop) / metrics.rowHeight) + 1;
	const col = Math.round((e.clientX - metrics.pageRect.left - metrics.padLeft) / metrics.charWidth) + 1;
	if (row < 1 || row > PAGE_ROWS || col < 1 || col > PAGE_COLS) {return;};
	if (row >= OVERLAY_START_ROW) {
		vscode.postMessage({ type: 'swapOverlay' });
	};
});

// Right-click: the Actions menu of the field/constant under the pointer, or of the record on blank
// space
page.addEventListener('contextmenu', e => {
	if (composeToggle.checked) {return;}; // Nothing editable while composing — same as drag.
	e.preventDefault();
	const el = e.target.closest('[data-line]');
	vscode.postMessage(el ? { type: 'actionsMenu', lineIndex: Number(el.dataset.line) } : { type: 'actionsMenu' });
});

document.addEventListener('mousemove', e => {
	if (!dragState) {return;};
	if (dragState.locked) {return;};
	if (!dragState.moved) {
		const dx = e.clientX - dragState.startX;
		const dy = e.clientY - dragState.startY;
		if (Math.hypot(dx, dy) < 4) {return;};
		dragState.moved = true;
		dragState.ghost = document.createElement('div');
		dragState.ghost.className = 'pf-ghost';
		// Fixed at the page's own origin; every subsequent move only ever writes the CSS
		// transform, never left/top — transform is compositor-only (no layout
		// recalculation), which is what actually makes the drag feel smooth, not how often
		// we compute a new cell.
		dragState.ghost.style.left = (dragState.metrics.pageRect.left + dragState.metrics.padLeft) + 'px';
		dragState.ghost.style.top = (dragState.metrics.pageRect.top + dragState.metrics.padTop) + 'px';
		dragState.ghost.style.width = (dragState.width * dragState.metrics.charWidth) + 'px';
		dragState.ghost.style.height = dragState.metrics.rowHeight + 'px';
		document.body.appendChild(dragState.ghost);
	};
	const cell = cellFromEvent(e, dragState);
	// Skip the DOM write entirely when the mouse moved but the snapped cell didn't —
	// avoids paying for a style update (and a message on drop) on every sub-cell pixel of
	// mouse jitter, not just avoiding layout thrashing.
	if (cell.row === dragState.row && cell.col === dragState.col) {return;};
	dragState.row = cell.row;
	dragState.col = cell.col;
	const x = (cell.col - 1) * dragState.metrics.charWidth;
	const y = (cell.row - 1) * dragState.metrics.rowHeight;
	dragState.ghost.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
});

function endDrag(shouldApply) {
	if (!dragState) {return;};
	if (dragState.moved) {
		if (dragState.ghost) {dragState.ghost.remove();};
		if (shouldApply) {
			vscode.postMessage({ type: 'moveItem', lineIndex: dragState.lineIndex, newRow: dragState.row, newCol: dragState.col, flow: dragState.flow });
		};
	} else if (shouldApply) {
		// Clicking an already-selected stacked cell again steps to the next item sharing
		// it, wrapping around — the only way to reach anything but the top-of-stack one
		// (see pf-stacked). Clicking a stacked cell that isn't already selected falls
		// through to the normal "select whatever's on top" behavior.
		let targetLine = dragState.lineIndex;
		if (dragState.stack && dragState.stack.length > 1) {
			const stackPos = dragState.stack.indexOf(currentHighlightLine);
			if (stackPos !== -1) {targetLine = dragState.stack[(stackPos + 1) % dragState.stack.length];};
		};
		vscode.postMessage({ type: 'gotoLine', lineIndex: targetLine });
	};
	dragState = null;
};

document.addEventListener('mouseup', () => endDrag(true));

document.addEventListener('keydown', e => {
	if (e.key !== 'Escape') {return;};
	if (placingKind) {
		setPlacingKind(null);
		return;
	};
	endDrag(false);
});

// ---- The selected field/constant's own keywords, under the toolbar ----
const toolbarRowSpacing = document.getElementById('toolbarRowSpacing');
const spacingList = document.getElementById('spacingList');

function renderSpacingRow(lineIndex) {
	spacingList.innerHTML = '';
	if (!showFieldKeywords) {
		toolbarRowSpacing.style.display = 'none';
		return;
	};
	const el = lineIndex === null || lineIndex === undefined
		? null
		: document.querySelector('[data-line="' + lineIndex + '"]');
	const parse = raw => { try { return JSON.parse(raw); } catch { return null; }; };
	const spacingEntries = (el && el.dataset.spacing && parse(el.dataset.spacing)) || [];
	const attrEntries = (el && el.dataset.attrs && parse(el.dataset.attrs)) || [];
	// Always there, dimmed when the selection has no keywords (or there's no selection), so
	// selecting something never moves the page down
	const empty = !spacingEntries.length && !attrEntries.length;
	toolbarRowSpacing.classList.toggle('pf-keywords-empty', empty);
	const scopeLabel = document.createElement('span');
	scopeLabel.className = 'pf-scope-label';
	scopeLabel.textContent = 'Field keywords';
	spacingList.appendChild(scopeLabel);
	if (empty) {
		scopeLabel.title = el ? 'The selected field/constant has no spacing or attribute keywords' : 'Select a field or constant to see its keywords';
		// An invisible keyword button, so the row is as tall as with one (a keyword button is
		// taller than the label alone)
		const placeholder = document.createElement('button');
		placeholder.type = 'button';
		placeholder.className = 'spacing-item-btn';
		placeholder.textContent = 'SPACEB(1)';
		placeholder.style.visibility = 'hidden';
		placeholder.tabIndex = -1;
		placeholder.setAttribute('aria-hidden', 'true');
		spacingList.appendChild(placeholder);
	};
	spacingEntries.forEach(entry => {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'spacing-item-btn' + (entry.active ? ' active' : '');
		btn.textContent = entry.keyword + '(' + entry.value + ')';
		btn.title = (entry.active ? 'Active' : 'Not active (indicator condition not met)') + ' — click to change ' + entry.keyword;
		btn.addEventListener('click', () => {
			vscode.postMessage({ type: 'editSpacing', lineIndex, keyword: entry.keyword });
		});
		spacingList.appendChild(btn);
	});
	if (spacingEntries.length && attrEntries.length) {
		const sep = document.createElement('span');
		sep.className = 'spacing-row-sep';
		spacingList.appendChild(sep);
	};
	attrEntries.forEach(entry => {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'spacing-item-btn' + (entry.active ? ' active' : '');
		btn.textContent = entry.label;
		btn.title = entry.title + (entry.active ? '' : ' — not active (indicator condition not met)') + ' — click to change';
		btn.addEventListener('click', () => {
			vscode.postMessage({ type: 'editAttributes', lineIndex, kind: entry.kind });
		});
		spacingList.appendChild(btn);
	});
	toolbarRowSpacing.style.display = '';
};

// ---- Fit to Screen and Zoom ----

// Scales #page (a fixed-size monospace grid) down or up so it fits entirely within the
// webview's own visible area, both width and height. pageScaleBox's own size is set to the
// *scaled* dimensions (CSS transform alone doesn't shrink an element's layout box) so
// .page-wrapper doesn't reserve the original, unscaled space around it. Click/drag math
// elsewhere (measure()) re-reads live getBoundingClientRect() at interaction time, so it stays
// correct at any scale without needing its own adjustment.
function applyFitToScreen() {
	if (!fitToScreenActive && !zoomActive) {
		page.style.transform = '';
		pageScaleBox.style.width = '';
		pageScaleBox.style.height = '';
		return;
	};
	const naturalWidth = page.offsetWidth;
	const naturalHeight = page.offsetHeight;
	if (!naturalWidth || !naturalHeight) {return;};
	if (zoomActive && !fitToScreenActive) {
		const zoomScale = zoomPercent / 100;
		page.style.transformOrigin = 'top left';
		page.style.transform = 'scale(' + zoomScale + ')';
		pageScaleBox.style.width = (naturalWidth * zoomScale) + 'px';
		pageScaleBox.style.height = (naturalHeight * zoomScale) + 'px';
		return;
	};
	const toolbarHeight = document.getElementById('toolbarContainer').getBoundingClientRect().height;
	const wrapperPadding = 32; // .page-wrapper's own 16px padding, both sides
	const availWidth = window.innerWidth - wrapperPadding;
	const availHeight = window.innerHeight - toolbarHeight - wrapperPadding;
	const scale = Math.max(0.1, Math.min(availWidth / naturalWidth, availHeight / naturalHeight));
	page.style.transformOrigin = 'top left';
	page.style.transform = 'scale(' + scale + ')';
	pageScaleBox.style.width = (naturalWidth * scale) + 'px';
	pageScaleBox.style.height = (naturalHeight * scale) + 'px';
};
window.addEventListener('resize', () => { if (fitToScreenActive) {applyFitToScreen();}; });

// ---- Selection ----
function applyHighlight(lineIndex, label) {
	document.querySelectorAll('.pf-highlight').forEach(el => el.classList.remove('pf-highlight'));
	currentHighlightLine = lineIndex;
	refreshSelectionButtonsState();
	if (lineIndex !== null && lineIndex !== undefined) {
		// A stacked cell only ever has one <span> in the DOM (see pf-stacked) — its own
		// data-line is whichever item is currently on top, not necessarily the one just
		// selected by cycling. Fall back to matching it via data-stack instead, so the
		// highlight square still lands on the right cell even for a non-top pick.
		const direct = document.querySelectorAll('[data-line="' + lineIndex + '"]');
		if (direct.length > 0) {
			direct.forEach(el => el.classList.add('pf-highlight'));
		} else {
			document.querySelectorAll('[data-stack]').forEach(el => {
				if (el.dataset.stack.split(',').map(Number).includes(lineIndex)) {el.classList.add('pf-highlight');};
			});
		};
	};
	renderSpacingRow(lineIndex);
	selectionLabel.textContent = label || '';
	selectionLabel.title = label || '';
};

function setFocusMode(active) {
	focusModeBtn.textContent = active ? '🗗 Show code' : '🗖 Focus';
	focusModeBtn.classList.toggle('active', active);
	// Opening Configuration "beside" this panel while focus mode has maximized its
	// editor group would silently break out of that maximized layout.
	configBtn.disabled = active;
};

function setRuler(active) {
	page.classList.toggle('pf-ruler-on', active);
	rulerBtn.classList.toggle('active', active);
};

// ---- Render: everything the page shows, sent by the extension on every change ----

/** Builds the overlay picker's options: every record but the one previewed. */
function fillOverlayOptions(data) {
	overlaySelect.innerHTML = '';
	const none = document.createElement('option');
	none.value = '';
	none.textContent = '(none)';
	overlaySelect.appendChild(none);
	data.recordNames.filter(name => name !== data.recordName).forEach(name => {
		const option = document.createElement('option');
		option.value = name;
		option.textContent = name;
		option.selected = name === data.overlayRecordName;
		overlaySelect.appendChild(option);
	});
	overlayRepeatToggle.checked = data.overlayRepeat;
	overlayRepeatToggle.disabled = !data.overlayRecordName;
};

function fillIndicators(data) {
	indicatorsLabel.style.display = data.indicatorNumbers.length > 0 ? '' : 'none';
	indicatorsToggle.checked = data.indicatorsEnabled;
	indicatorRow.style.display = data.indicatorsEnabled ? '' : 'none';
	indicatorList.innerHTML = '';
	if (!data.indicatorsEnabled) {return;};
	data.indicatorNumbers.forEach(n => {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'indicator-btn' + (data.activeIndicators.includes(n) ? ' active' : '');
		btn.dataset.indicator = String(n);
		btn.textContent = String(n);
		indicatorList.appendChild(btn);
	});
};

function applyRender(data) {
	// Whatever was half done on the page it replaces is dropped
	setPlacingKind(null);
	endDrag(false);

	PAGE_ROWS = data.rows;
	PAGE_COLS = data.cols;
	// The height of a line, so the page has the paper's proportions (see .page in preview.css)
	page.style.setProperty('--pf-line', String(data.rowHeightEm));
	OVERLAY_START_ROW = data.overlayStartRow;
	showFieldKeywords = data.showFieldKeywords;
	const namesChanged = JSON.stringify(recordNames) !== JSON.stringify(data.recordNames);
	recordNames = data.recordNames;

	// AFPDS keywords the preview can't draw
	afpdsWarning.textContent = data.afpdsKeywords.length > 0
		? '⚠️ This record uses AFPDS keyword(s) not supported by the preview yet: ' + data.afpdsKeywords.join(', ') + '. What\'s shown below may be incomplete.'
		: '';
	afpdsWarning.style.display = data.afpdsKeywords.length > 0 ? '' : 'none';

	// Program fields (&FIELD) placing something on the page, with the value each is drawn with;
	// marked while any is still an example
	const programValues = data.programValues;
	const hasExamples = programValues.some(field => field.example);
	programValuesBtn.style.display = programValues.length > 0 ? '' : 'none';
	programValuesBtn.classList.toggle('pf-has-examples', hasExamples);
	programValuesBtn.textContent = '📐 Program values: ' + programValues
		.map(field => '&' + field.name + ' ' + field.value + (field.example ? ' (example)' : '')).join(', ');
	programValuesBtn.title = 'The program sets these fields when it runs; the page is drawn with these values'
		+ (hasExamples ? ', some of them examples' : '') + '. Click to change them (saved for this source)';

	// What's on the page, and its size
	info.textContent = data.sequence.length > 0 ? 'Sequence of ' + data.sequence.length + ' records' : data.recordName;

	// Referenced fields whose length isn't known yet: a warning, clicked to resolve them all
	const pending = data.pendingReferencedCount || 0;
	pendingRefsBtn.style.display = pending > 0 ? '' : 'none';
	pendingRefsBtn.textContent = '⚠ ' + pending + ' referenced field' + (pending === 1 ? '' : 's') + ' pending';
	pendingRefsBtn.title = 'Their length isn\'t known until they\'re resolved (from this source, or from the connected IBM i) — click to resolve them all';

	// Toolbar
	setFocusMode(data.focusModeActive);
	fitToScreenActive = data.fitToScreen;
	zoomActive = data.zoomActive;
	zoomPercent = data.zoomPercent;
	fitScreenBtn.classList.toggle('active', fitToScreenActive);
	zoomInput.value = zoomPercent;
	pageSetupSummary.textContent = pageSetupText(data.pageSetup) + (data.pageSetupSaved ? '' : ' (default)');
	pageSetupSummary.title = data.pageSetupSaved
		? 'Saved for this source'
		: 'Not saved: the default for this source (its PAGESIZE, or the size that fits everything in it)';
	fillOverlayOptions(data);
	fillIndicators(data);
	composeToggle.checked = data.sequence.length > 0;
	fillSequenceRows(data.sequence, namesChanged);

	// The page, and the file's and the record's keywords beside it
	fileRow.innerHTML = data.fileRowHtml;
	recordGutter.innerHTML = data.recordBadgeHtml;
	recordGutter.style.display = data.recordBadgeHtml ? '' : 'none';
	page.innerHTML = data.pagesHtml;
	setRuler(data.showRuler);
	page.classList.toggle('pf-marker-always', data.markerAlwaysVisible);

	setComposeMode(composeToggle.checked);
	applyFitToScreen();
	applyHighlight(data.highlightLineIndex, data.selectionLabel);

	// Another record (or a composed sequence) starts at the top; the same one keeps its place
	if (data.scrollScope !== lastScrollScope) {
		scrollView.scrollTop = 0;
		scrollView.scrollLeft = 0;
		lastScrollScope = data.scrollScope;
	};
};

window.addEventListener('message', event => {
	const data = event.data;
	if (data.type === 'render') {applyRender(data);};
	if (data.type === 'highlightLine') {applyHighlight(data.lineIndex, data.label);};
	if (data.type === 'focusModeChanged') {setFocusMode(data.active);};
	if (data.type === 'rulerChanged') {setRuler(data.active);};
	if (data.type === 'fitToScreenChanged') {
		fitToScreenActive = data.active;
		zoomActive = data.zoomActive;
		zoomPercent = data.zoomPercent;
		zoomInput.value = zoomPercent;
		fitScreenBtn.classList.toggle('active', fitToScreenActive);
		applyFitToScreen();
	};
});

// The page is ready: the extension sends its first render
vscode.postMessage({ type: 'ready' });
