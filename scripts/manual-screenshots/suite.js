// Runs inside the test VS Code (started by ../readme-screenshots/launch.js). For each scene of
// scenes.json it opens the source, selects an element in the tree, opens the preview or a command's
// menu, and photographs the test VS Code's window with macOS's screencapture. crop.py then keeps
// the part the manual needs.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const here = __dirname;
const repo = path.resolve(here, '../..');
const work = path.resolve(here, '../readme-screenshots/.work');
const outDir = path.join(work, 'manual-png');
// The folder open in the test VS Code (see make.sh): a source from anywhere else would show its
// full path, with the user's name, in the pictures
const sources = path.join(work, 'manual', 'sources');
const out = file => require(path.join(repo, 'out', file));
const { ExtensionState } = out('prtf-edit.states/state.js');
const { RecordPreviewPanel } = out('prtf-edit.webview/prtf-edit.record-preview-panel.js');
const { savePageSetup, forgetPageSetup, saveProgramValues } = out('prtf-edit.utils/prtf-edit.page-setup.js');
const { editAttributes } = out('prtf-edit.commands/prtf-edit.edit-attributes.js');
const { recordShapes, shapeDraftOf } = out('prtf-edit.commands/prtf-edit.edit-shapes.js');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The test VS Code's window: the one whose process runs from .vscode-test (see winlist.swift). */
function testWindowId() {
    const lines = execFileSync(path.join(work, 'winlist'), { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    for (const line of lines) {
        const [id, pid] = line.split(' ');
        const command = execFileSync('ps', ['-o', 'command=', '-p', pid], { encoding: 'utf8' });
        if (command.includes('.vscode-test')) {
            return id;
        }
    }
    throw new Error('Test VS Code window not found:\n' + lines.join('\n'));
}

async function shot(name) {
    // No notifications over the picture
    await vscode.commands.executeCommand('notifications.clearAll');
    await wait(400);
    execFileSync('screencapture', ['-x', '-o', '-l' + testWindowId(), path.join(outDir, name + '.png')]);
    console.log('shot', name);
}

const recordOf = name => ExtensionState.lastPrtfElements.find(e => e.kind === 'record' && e.name === name);

/** A record's field, or constant (its text with the opening quote), whose name starts like this. */
function elementOf(recordName, start) {
    const element = ExtensionState.lastPrtfElements.find(e =>
        (e.kind === 'field' || e.kind === 'constant') && e.recordname === recordName && e.name.startsWith(start));
    if (!element) {
        throw new Error(`Element not found: ${start} in ${recordName}`);
    }
    return element;
}

/** Selects in the tree the scene's record, with its fields open, or an element of it. */
async function selectInTree(scene) {
    const tree = ExtensionState.treeProvider;
    const view = ExtensionState.treeView;
    await tree.collapseToRecords();
    let record;
    for (const root of tree.getChildren(undefined)) {
        record = record || (root.source.role === 'records'
            ? tree.getChildren(root).find(child => child.source.name === scene.record) : undefined);
    }
    if (!record) {
        throw new Error('Record not found: ' + scene.record);
    }
    await view.reveal(record, { select: true, focus: true, expand: true });
    for (const child of tree.getChildren(record)) {
        await view.reveal(child, { select: false, focus: false, expand: true }).then(undefined, () => { });
    }
    if (!scene.element) {
        return record;
    }
    const node = tree.buildNodeFor(scene.record, elementOf(scene.record, scene.element).lineIndex);
    await view.reveal(node, { select: true, focus: true, expand: true });
    return node;
}

/** Opens the scene's preview, set as if with its toolbar. */
async function openPreview(scene, source) {
    await (scene.pageSetup ? savePageSetup(source, scene.pageSetup) : forgetPageSetup(source));
    await saveProgramValues(source, scene.programValues || {});
    await vscode.commands.executeCommand('prtf-edit.preview-record-by-name', scene.record);
    await wait(2500);
    const preview = RecordPreviewPanel.current;
    if (scene.sourceShare) {
        await vscode.commands.executeCommand('vscode.setEditorLayout', {
            orientation: 0,
            groups: [{ size: scene.sourceShare }, { size: 1 - scene.sourceShare }]
        });
        await wait(800);
    }
    if (scene.zoom) {
        preview.fitToScreen = false;
        preview.zoomActive = true;
        preview.zoomPercent = scene.zoom;
        preview.render();
        await wait(600);
    }
    // What the page would send when its buttons are clicked
    for (const message of scene.messages || []) {
        await preview.onDidReceiveMessage(message);
        await wait(500);
    }
    return preview;
}

async function runScene(scene) {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.commands.executeCommand('workbench.action.closePanel');
    const file = scene.file || 'demo-invoice.prtf';
    let doc = await vscode.workspace.openTextDocument(path.join(sources, file));
    if (doc.languageId !== 'dds.prtf') {
        doc = await vscode.languages.setTextDocumentLanguage(doc, 'dds.prtf');
    }
    const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
    await wait(1500);
    await vscode.commands.executeCommand('prtf-edit.schema-view.focus');
    await wait(500);
    const node = await selectInTree(scene);
    await wait(500);

    const failed = error => console.log('command failed', scene.name, error && error.message);
    const preview = scene.preview ? await openPreview(scene, doc.uri) : undefined;
    if (preview) {
        await selectInTree(scene);
    }
    const line = scene.cursorLine || recordOf(scene.record).lineIndex + 1;
    const position = new vscode.Position(line - 1, 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.AtTop);
    await wait(500);
    if (scene.select) {
        await preview.onDidReceiveMessage({ type: 'gotoLine', lineIndex: elementOf(scene.record, scene.select).lineIndex });
        await wait(600);
    }
    if (scene.panel) {
        await vscode.commands.executeCommand(scene.panel);
    }

    // A menu stays open until it's answered, so it isn't awaited
    if (scene.command) {
        const run = vscode.commands.executeCommand('prtf-edit.' + scene.command, node);
        run.then(undefined, failed);
        if (scene.await) {
            await run;
        }
    } else if (scene.editAttribute) {
        editAttributes(node.source.lineIndex, scene.editAttribute).then(undefined, failed);
    } else if (scene.open) {
        preview.onDidReceiveMessage(scene.open).then(undefined, failed);
    } else if (scene.action) {
        const lineIndex = scene.action === true ? undefined : elementOf(scene.record, scene.action).lineIndex;
        preview.onDidReceiveMessage({ type: 'actionsMenu', lineIndex }).then(undefined, failed);
    } else if (scene.shapes) {
        preview.showShapesMenu(scene.record).then(undefined, failed);
    } else if (scene.shape) {
        const shape = recordShapes(recordOf(scene.record)).find(found => found.keyword === scene.shape);
        const args = shape.text.substring(shape.keyword.length + 1, shape.text.length - 1);
        preview.editShapeDraft(shapeDraftOf(shape.keyword, args), false).then(undefined, failed);
    }
    await wait(1500);
    await shot(scene.name);
    await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
    await wait(300);
}

exports.run = async function () {
    fs.mkdirSync(outDir, { recursive: true });
    const pkg = require(path.join(repo, 'package.json'));
    await vscode.extensions.getExtension(pkg.publisher + '.' + pkg.name).activate();

    // A test VS Code starts with the default theme, whatever the settings say: switching it applies it
    const workbench = vscode.workspace.getConfiguration('workbench');
    const theme = workbench.get('colorTheme');
    await workbench.update('colorTheme', theme === 'Default Dark+' ? 'Default Light+' : 'Default Dark+', vscode.ConfigurationTarget.Global);
    await wait(800);
    await workbench.update('colorTheme', theme, vscode.ConfigurationTarget.Global);
    await wait(1500);
    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar').then(undefined, () => { });

    // SCENES=ui-tree,ui-edit-field takes only those
    const only = process.env.SCENES ? process.env.SCENES.split(',') : null;
    const scenes = JSON.parse(fs.readFileSync(path.join(here, 'scenes.json'), 'utf8'))
        .filter(scene => !only || only.includes(scene.name));
    for (const scene of scenes) {
        try {
            await runScene(scene);
        } catch (error) {
            console.log('scene failed', scene.name, error && error.message);
            await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
        }
    }
};
