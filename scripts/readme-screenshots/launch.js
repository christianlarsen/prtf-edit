// Starts a test VS Code with the extension (from out/) and runs suite.js in it, which photographs
// the window for each scene of scenes.json. Everything it needs (profile, extensions, captures)
// goes in .work/, which isn't committed. SUITE=path/to/suite.js runs another one in its place, and
// SOURCES=folder opens that one: the manual's screenshots (../manual-screenshots) are made with them.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const here = __dirname;
const repo = path.resolve(here, '../..');
const work = path.join(here, '.work');
const { runTests, downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath } =
    require(path.join(repo, 'node_modules/@vscode/test-electron'));

// Colors the DDS source and gives it the dds.prtf language, as in a usual setup
const GRAMMAR_EXTENSION = 'barrettotte.ibmi-languages';

async function main() {
    const vscodeExecutable = await downloadAndUnzipVSCode({ cachePath: path.join(repo, '.vscode-test') });
    const extensionsDir = path.join(work, 'extensions');
    const userDataDir = path.join(work, 'user-data');

    // Always the same settings (theme, no minimap, no tips...)
    fs.mkdirSync(path.join(userDataDir, 'User'), { recursive: true });
    fs.copyFileSync(path.join(here, 'settings.json'), path.join(userDataDir, 'User', 'settings.json'));

    // Installed once with the test VS Code's own CLI: a copied folder would be removed at startup
    const installed = fs.existsSync(extensionsDir) && fs.readdirSync(extensionsDir).some(name => name.startsWith(GRAMMAR_EXTENSION));
    if (!installed) {
        const [cli, ...args] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutable);
        spawnSync(cli, [...args, '--extensions-dir', extensionsDir, '--install-extension', GRAMMAR_EXTENSION], { stdio: 'inherit' });
    }

    await runTests({
        vscodeExecutablePath: vscodeExecutable,
        extensionDevelopmentPath: repo,
        extensionTestsPath: process.env.SUITE || path.join(here, 'suite.js'),
        launchArgs: [process.env.SOURCES || path.join(here, 'sources'), '--extensions-dir', extensionsDir, '--user-data-dir', userDataDir]
    });
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
