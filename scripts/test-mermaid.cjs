// Exercise the real bundled renderer and preload with a disposable note and a stub drawing process.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(process.argv[2], 'resources/app.asar');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'NoteSimple-menu-')));
app.whenReady().then(async () => {
  const product = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(product.productName, 'NoteSimple');
  assert.equal(product.version, require('../package.json').version);
  const desktop = path.join(root, 'dist-electron');
  assert.deepEqual(fs.readdirSync(desktop).sort(), ['main.cjs', 'preload.cjs']);
  for (const entry of ['main', 'preload']) {
    assert.doesNotMatch(fs.readFileSync(path.join(desktop, entry + '.cjs'), 'utf8'),
      /note-bridge-request|set-mcp-enabled|mcp-endpoint\.json|NoteSimpleMcp\.exe/);
  }
  let calls = 0;
  ipcMain.handle('initialize', () => ({ session: null, files: [], recent: [], version: product.version, autosaveFolder: '' }));
  ipcMain.handle('checkpoint', () => {});
  ipcMain.handle('autosave', () => ({}));
  ipcMain.handle('edit-drawing', (_event, src) => { assert.equal(src, null); calls++; });
  const win = new BrowserWindow({ show: false, width: 1380, height: 940, webPreferences: {
    preload: path.join(desktop, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false,
  }});
  await win.loadFile(path.join(root, 'dist/index.html'));
  const run = expression => win.webContents.executeJavaScript(expression);
  async function waitFor(expression) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await run(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Missing UI state ' + expression);
  }
  async function click(label) {
    const button = "Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === " + JSON.stringify(label) + ")";
    await waitFor("Boolean(" + button + ")");
    await run(button + '.click()');
  }
  await click('Help');
  await click('About NoteSimple');
  await waitFor("document.querySelector('.decision-message')?.textContent.startsWith('Version " + product.version + "\\n')");
  assert.equal(await run("document.querySelector('.modal h2').textContent"), 'NoteSimple');
  await click('Close');
  console.log('PASS: Help → About NoteSimple displays', product.version);
  await click('Tools');
  await waitFor("document.querySelector('.dropdown img')?.naturalWidth > 0");
  const menu = await run("document.querySelector('.dropdown').innerText");
  assert.equal(menu.match(/Mermaid Editor/g)?.length, 1);
  assert.doesNotMatch(menu, /Flowfly|Local MCP|Mermaid flowchart/i);
  assert.equal(await run("typeof window.desktop.mcp"), 'undefined');
  await click('Mermaid Editor…');
  await click('Cancel');
  assert.equal(calls, 0);
  await click('Tools');
  await click('Mermaid Editor…');
  await click('Drawing');
  await waitFor("!document.querySelector('.modal-backdrop') && !document.querySelector('.drawing-status')");
  assert.equal(calls, 1);
  await run("document.querySelector('[aria-label=\"Insert block\"]').click()");
  await click('Mermaid Editor…');
  await click('Flowchart');
  await waitFor("document.querySelector('dialog[open] #flowchart-title')?.textContent === 'Mermaid Editor'");
  await waitFor("document.querySelector('dialog[open] .flowchart-title img')?.naturalWidth > 0");
  console.log('PASS: packaged menu, icons, Cancel, Drawing IPC, Flowchart dialog and no default MCP bridge.');
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
