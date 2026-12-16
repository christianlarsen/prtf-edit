// Runs inside the test VS Code (see launch.js). For each scene of scenes.json it opens the source,
// selects the record in the tree, opens its preview and photographs the test VS Code's window with
// macOS's screencapture. crop.py then keeps the part the README needs.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const here = __dirname;
const repo = path.resolve(here, '../..');
const sources = path.join(here, 'sources');
const work = path.join(here, '.work');
const outDir = path.join(work, 'png');
const { ExtensionState } = require(path.join(repo, 'out/prtf-edit.states/state.js'));
const { RecordPreviewPanel } = require(path.join(repo, 'out/prtf-edit.webview/prtf-edit.record-preview-panel.js'));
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

/** Reveals and selects a record in the tree, with its fields and constants open. */
async function selectRecord(recordName) {
    const tree = ExtensionState.treeProvider;
    const view = ExtensionState.treeView;
    const find = async (node) => {
        for (const child of tree.getChildren(node)) {
            if (child.source.kind === 'record' && child.source.name === recordName) {
                return child;
            }
            if (child.collapsibleState !== vscode.TreeItemCollapsibleState.None && child.source.kind !== 'record') {
                const found = await find(child);
                if (found) {
                    return found;
                }
            }
        }
        return undefined;
    };
    const record = await find(undefined);
    if (!record) {
        throw new Error('Record not found: ' + recordName);
    }
    await view.reveal(record, { select: true, focus: true, expand: true });
    for (const child of tree.getChildren(record)) {
        if (child.collapsibleState !== vscode.TreeItemCollapsibleState.None) {
            await view.reveal(child, { select: false, focus: false, expand: true }).then(undefined, () => { });
        }
    }
    return record;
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
    await vscode.commands.executeCommand('workbench.action.closePanel').then(undefined, () => { });

    // SCENES=overview takes only those
    const only = process.env.SCENES ? process.env.SCENES.split(',') : null;
    const scenes = JSON.parse(fs.readFileSync(path.join(here, 'scenes.json'), 'utf8'))
        .filter(scene => !only || only.includes(scene.name));

    for (const scene of scenes) {
        try {
            await vscode.commands.executeCommand('workbench.action.closeAllEditors');
            let doc = await vscode.workspace.openTextDocument(path.join(sources, scene.file || 'demo-invoice.prtf'));
            if (doc.languageId !== 'dds.prtf') {
                doc = await vscode.languages.setTextDocumentLanguage(doc, 'dds.prtf');
            }
            const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
            await wait(1500);
            await vscode.commands.executeCommand('prtf-edit.schema-view.focus');
            await wait(500);
            await selectRecord(scene.record);
            await wait(500);

            await vscode.commands.executeCommand('prtf-edit.preview-record-by-name', scene.record);
            await wait(2500);
            // The share of the width the source gets (the preview gets the rest)
            if (scene.sourceShare) {
                await vscode.commands.executeCommand('vscode.setEditorLayout', {
                    orientation: 0,
                    groups: [{ size: scene.sourceShare }, { size: 1 - scene.sourceShare }]
                });
                await wait(800);
            }
            // The page at a smaller zoom, as if typed in the toolbar's Zoom box, so its width fits
            if (scene.zoom) {
                const preview = RecordPreviewPanel.current;
                preview.fitToScreen = false;
                preview.zoomActive = true;
                preview.zoomPercent = scene.zoom;
                preview.render();
                await wait(1000);
            }
            if (scene.cursorLine) {
                const position = new vscode.Position(scene.cursorLine - 1, 0);
                editor.selection = new vscode.Selection(position, position);
                editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.AtTop);
            }
            await selectRecord(scene.record);
            await wait(1200);
            await shot(scene.name);
        } catch (error) {
            console.log('scene failed', scene.name, error && error.message);
        }
    }
};
