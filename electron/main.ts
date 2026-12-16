import { app, BrowserWindow, Menu, MessageChannelMain, dialog, ipcMain, clipboard, ClipboardItem, shell, protocol, net, session } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import { atomicWrite, fileStamp, inside } from './storage';
import { AutosaveStore } from './autosave';
import { suggestFilename } from './filename';
import { editorContextMenu } from './context-menu';
import { NoteBridge } from './note-bridge';
import { editFlowfly } from './flowfly';
import type { NoteReply, NoteRequest } from './note-bridge-protocol';
import { maxDiagramChars, type DocumentTab, type SessionData } from '../src/shared';

protocol.registerSchemesAsPrivileged([{ scheme: 'notesimple', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
if (process.env.NOTESIMPLE_TEST_DATA) app.setPath('userData', path.resolve(process.env.NOTESIMPLE_TEST_DATA));
if (process.env.NOTESIMPLE_TEST_DATA) app.setPath('documents', path.join(path.resolve(process.env.NOTESIMPLE_TEST_DATA), 'Documents'));
app.setName('NoteSimple');
app.setAppUserModelId('com.notesimple.desktop');
let win: BrowserWindow;
let closeAllowed = false;
let editingFlowfly = false;
let recent: string[] = [];
const opened = new Map<string, string>();
const printPages = new Map<string, string>();
const dataFile = () => path.join(app.getPath('userData'), 'session.json');
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
const allowed = /\.(md|markdown|txt)$/i;
const imageTypes: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.avif': 'image/avif' };
const safeText = (value: unknown, limit = 20_000_000): value is string => typeof value === 'string' && value.length <= limit;
let checkpointQueue = Promise.resolve();
let autosaves: AutosaveStore;
let noteBridge: NoteBridge;
function dispatchNoteRequest(request: NoteRequest): Promise<NoteReply> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannelMain();
    const timeout = 4_000;
    const timer = setTimeout(() => finish({ ok: false, error: 'The NoteSimple editor did not respond. Check the tab before retrying a write.' }), timeout);
    function finish(reply: NoteReply) {
      clearTimeout(timer);
      port1.close();
      resolve(reply);
    }
    port1.once('message', ({ data }) => finish(data as NoteReply));
    port1.start();
    try { win.webContents.postMessage('note-bridge-request', { request, deadline: Date.now() + timeout }, [port2]); }
    catch { port2.close(); finish({ ok: false, error: 'The NoteSimple editor is unavailable.' }); }
  });
}
async function readJson<T>(file: string): Promise<T | null> { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return null; } }
async function readFiles(paths: string[]) {
  const tabs: DocumentTab[] = [];
  for (const input of paths.slice(0, 30)) {
    if (!safeText(input, 32000) || !allowed.test(input)) continue;
    const file = path.resolve(input);
    try {
      if ((await fs.stat(file)).size > 20_000_000) throw new Error('This file exceeds the 20 MB document limit.');
      const bytes = await fs.readFile(file);
      // Preserve UTF-8 (including an existing BOM); avoid silently corrupting legacy encodings.
      if (bytes.includes(0)) throw new Error('Please convert this file to UTF-8 before opening it.');
      const markdown = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      const existing = Array.from(opened).find(([, p]) => p.toLowerCase() === file.toLowerCase());
      const id = existing?.[0] ?? randomUUID();
      opened.set(id, file);
      tabs.push({ id, path: file, title: path.basename(file), markdown, saved: markdown, stamp: await fileStamp(file), mode: 'rich', revision: 0 });
      recent = [file, ...recent.filter((p) => p.toLowerCase() !== file.toLowerCase())].slice(0, 15);
    } catch (error) { await dialog.showMessageBox(win, { type: 'error', title: 'Cannot open file', message: path.basename(file), detail: String(error) }); }
  }
  await atomicWrite(recentFile(), JSON.stringify(recent));
  return tabs;
}
function bind(name: string, handler: (...args: any[]) => any) {
  ipcMain.handle(name, (event, ...args) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('Invalid caller');
    return handler(...args);
  });
}
async function localImage(id: string, source: string) {
  const docPath = opened.get(id);
  if (!docPath || !safeText(source, 32000)) return null;
  let relative = source;
  if (source.startsWith('notesimple://asset/')) {
    const url = new URL(source);
    const parts = url.pathname.slice(1).split('/');
    if (decodeURIComponent(parts[0]) !== id) return null;
    relative = decodeURIComponent(parts.slice(1).join('/'));
  }
  try { relative = decodeURIComponent(relative); } catch { /* a literal percent in a filename */ }
  const base = path.dirname(docPath);
  const candidate = path.resolve(base, relative);
  if (!inside(base, candidate) || !imageTypes[path.extname(candidate).toLowerCase()]) return null;
  const realBase = await fs.realpath(base);
  const realFile = await fs.realpath(candidate);
  if (!inside(realBase, realFile)) return null;
  if ((await fs.stat(realFile)).size > 25_000_000) return null;
  return { file: realFile, mime: imageTypes[path.extname(realFile).toLowerCase()] };
}
function createMenu() {
  const command = (label: string, key: string, accelerator?: string): Electron.MenuItemConstructorOptions => ({ label, accelerator, click: () => win.webContents.send('command', key) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [command('New', 'new', 'Ctrl+N'), command('Open…', 'open', 'Ctrl+O'), command('Save', 'save', 'Ctrl+S'), command('Save As…', 'save-as', 'Ctrl+Shift+S'), { type: 'separator' }, command('Export PDF…', 'export-pdf'), command('Export HTML…', 'export-html'), { type: 'separator' }, command('Close tab', 'close-tab', 'Ctrl+W'), { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, command('Paste as plain text', 'paste-plain', 'Ctrl+Shift+V'), command('Copy as Markdown', 'copy-markdown', 'Ctrl+Shift+C'), command('Copy formatted document', 'copy-rich'), { type: 'separator' }, { role: 'selectAll' }, command('Find / Replace…', 'find', 'Ctrl+F')] },
    { label: 'View', submenu: [command('Rich text', 'mode-rich'), command('Markdown source', 'mode-source'), command('Read', 'mode-read'), { type: 'separator' }, command('Zoom in', 'zoom-in', 'Ctrl+='), command('Zoom out', 'zoom-out', 'Ctrl+-'), command('Reset zoom', 'zoom-reset', 'Ctrl+0'), { role: 'togglefullscreen' }] },
    { label: 'Tools', submenu: [command('Flowfly…', 'flowfly'), command('Mermaid flowchart…', 'flowchart'), { type: 'separator' }, command('Syntax coloring / Preferences…', 'preferences'), command('Open automatic saves', 'open-autosaves')] },
    { label: 'Help', submenu: [command('Markdown guide', 'guide'), { label: `About NoteSimple ${app.getVersion()}`, click: () => dialog.showMessageBox(win, { message: 'NoteSimple', detail: `Version ${app.getVersion()}\nMarkdown notes for engineers.\n\nCreated by Liel R. · Apache 2.0` }) }] },
  ]));
}

// An older Codex registration can call the GUI executable with the bridge script.
// Reject that launch before it can open a window or focus the running editor.
const legacyMcpLaunch = app.isPackaged && process.argv.slice(1).some((arg) => path.basename(arg).toLowerCase() === 'notesimple-mcp.cjs');
const primaryInstance = !legacyMcpLaunch && app.requestSingleInstanceLock();
if (legacyMcpLaunch) app.exit(1);
else if (!primaryInstance) app.quit();
app.on('second-instance', async (_event, argv) => {
  if (!win) return;
  const files = await readFiles(argv.filter((arg) => allowed.test(arg) && path.isAbsolute(arg)));
  if (files.length) win.webContents.send('files', files);
  if (win.isMinimized()) win.restore(); win.show(); win.focus();
});
if (primaryInstance) app.whenReady().then(async () => {
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.mkdir(app.getPath('documents'), { recursive: true });
  autosaves = new AutosaveStore(path.join(app.getPath('documents'), 'NoteSimple'));
  noteBridge = new NoteBridge(app.getPath('userData'), dispatchNoteRequest);
  recent = (await readJson<string[]>(recentFile()) ?? []).filter((p) => typeof p === 'string');
  protocol.handle('notesimple', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname === 'print') {
        const html = printPages.get(url.pathname.slice(1));
        return new Response(html ?? 'Not found', { status: html ? 200 : 404, headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'none'" } });
      }
      if (url.hostname === 'asset') {
        const parts = url.pathname.slice(1).split('/');
        const asset = await localImage(decodeURIComponent(parts[0]), decodeURIComponent(parts.slice(1).join('/')));
        return asset ? new Response(await fs.readFile(asset.file), { headers: { 'Content-Type': asset.mime } }) : new Response('Image unavailable', { status: 404 });
      }
      if (url.hostname !== 'app') return new Response('Not found', { status: 404 });
      const base = path.join(app.getAppPath(), 'dist');
      const target = path.resolve(base, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^\/+/, ''));
      if (!inside(base, target)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(target).toString());
    } catch { return new Response('Not found', { status: 404 }); }
  });
  win = new BrowserWindow({ width: 1380, height: 940, minWidth: 780, minHeight: 580, title: 'NoteSimple', icon: path.join(app.getAppPath(), 'assets/app.ico'), backgroundColor: '#F9F9F9', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true } });
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.webContents.on('context-menu', (_event, params) => {
    const items = editorContextMenu(win.webContents, params);
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  createMenu();
  win.on('close', (event) => { if (!closeAllowed) { event.preventDefault(); win.webContents.send('close-request'); } });
  ipcMain.on('close-ready', (event) => { if (event.sender === win.webContents) { closeAllowed = true; win.close(); } });
  ipcMain.on('set-title', (event, title) => { if (event.sender === win.webContents && safeText(title, 500)) win.setTitle(title); });
  bind('edit-flowfly', async source => {
    if (editingFlowfly) throw new Error('Close the current Flowfly window first.');
    editingFlowfly = true;
    try {
      const exe = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'Flowfly.exe');
      await editFlowfly(exe, path.join(app.getPath('userData'), 'Flowfly'), source, url =>
        new Promise<void>((resolve, reject) => {
          const { port1, port2 } = new MessageChannelMain();
          const timer = setTimeout(() => finish('NoteSimple did not acknowledge the diagram.'), 15000);
          function finish(error?: string) {
            clearTimeout(timer);
            port1.close();
            if (error) reject(new Error(error));
            else resolve();
          }
          port1.once('message', event => finish(event.data));
          port1.start();
          win.webContents.postMessage('flowfly-save', url, [port2]);
        }));
    } finally { editingFlowfly = false; }
  });
  bind('initialize', async () => {
    const restored = await readJson<SessionData>(dataFile());
    if (restored && Array.isArray(restored.tabs)) for (const tab of restored.tabs) if (typeof tab.id === 'string' && typeof tab.path === 'string' && allowed.test(tab.path)) opened.set(tab.id, tab.path);
    const args = process.argv.filter((arg) => allowed.test(arg) && path.isAbsolute(arg));
    return { session: restored, files: await readFiles(args), recent, version: app.getVersion(), autosaveFolder: autosaves.folder, mcpEnabled: noteBridge.enabled };
  });
  bind('set-mcp-enabled', (enabled) => {
    if (typeof enabled !== 'boolean') throw new Error('Invalid local MCP setting.');
    return noteBridge.setEnabled(enabled);
  });
  bind('open', async () => { const result = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Markdown and text', extensions: ['md', 'markdown', 'txt'] }] }); return result.canceled ? [] : readFiles(result.filePaths); });
  bind('open-recent', (file) => recent.includes(file) ? readFiles([file]) : []);
  bind('open-drop', async (files) => { if (Array.isArray(files)) win.webContents.send('files', await readFiles(files)); });
  bind('checkpoint', (state: SessionData) => {
    if (!state || !Array.isArray(state.tabs) || state.tabs.length > 100 || !safeText(JSON.stringify(state), 60_000_000)) throw new Error('Invalid session');
    checkpointQueue = checkpointQueue.catch(() => {}).then(() => atomicWrite(dataFile(), JSON.stringify(state)));
    return checkpointQueue;
  });
  bind('autosave', (tabs: DocumentTab[]) => {
    if (!Array.isArray(tabs)) throw new Error('Invalid automatic-save documents.');
    return autosaves.save(tabs.map(({ id, title, markdown, path }) => ({ id, title, markdown, path })));
  });
  bind('open-autosaves', async () => { await fs.mkdir(autosaves.folder, { recursive: true }); const error = await shell.openPath(autosaves.folder); if (error) throw new Error(error); });
  bind('confirm-close', async (title) => { const result = await dialog.showMessageBox(win, { type: 'question', title: 'Unsaved changes', message: `Save changes to ${String(title).slice(0, 250)}?`, detail: 'Discard closes this tab without saving the original file. Its automatic copy in Documents\\NoteSimple is retained for 30 days after the last edit.', buttons: ['Save', 'Discard', 'Cancel'], defaultId: 0, cancelId: 2 }); return ['save', 'discard', 'cancel'][result.response]; });
  bind('check-file', async (id, stamp) => {
    const file = opened.get(id); if (!file) return { changed: false };
    try { const current = await fileStamp(file); if (current === stamp) return { changed: false }; return { changed: true, markdown: await fs.readFile(file, 'utf8'), stamp: current }; } catch { return { changed: true, missing: true }; }
  });
  bind('save', async (tab: DocumentTab, saveAs: boolean, overwrite: boolean) => {
    if (!tab || !safeText(tab.markdown) || !safeText(tab.id, 100)) throw new Error('Invalid document');
    try {
      let file = opened.get(tab.id);
      if (file && !saveAs) {
        let current: string | null = null;
        try { current = await fileStamp(file); } catch { /* deleted file */ }
        if (current !== tab.stamp && !overwrite) return { conflict: true };
      }
      if (!file || saveAs) {
        const result = await dialog.showSaveDialog(win, { defaultPath: file ?? suggestFilename(tab.markdown, tab.title), filters: [{ name: 'Markdown', extensions: ['md'] }, { name: 'Text', extensions: ['txt'] }] });
        if (result.canceled || !result.filePath) return { canceled: true };
        const selected = path.resolve(result.filePath);
        const collision = Array.from(opened).find(([id, other]) => id !== tab.id && other.toLowerCase() === selected.toLowerCase());
        if (collision) return { error: 'That file is already open in another tab. Save to another filename.' };
        if (file && path.dirname(file).toLowerCase() !== path.dirname(selected).toLowerCase()) {
          const urls = new Set<string>();
          visit(unified().use(remarkParse).parse(tab.markdown), (node: any) => { if (['image', 'definition'].includes(node.type) && typeof node.url === 'string' && !/^[a-z][a-z\d+.-]*:/i.test(node.url)) urls.add(node.url); });
          const targetBase = path.dirname(selected);
          for (const url of urls) {
            const asset = await localImage(tab.id, url); if (!asset) continue;
            let relative = url; try { relative = decodeURIComponent(url); } catch { /* literal percent */ }
            const target = path.resolve(targetBase, relative);
            if (!inside(targetBase, target)) throw new Error('An image path points outside the destination folder.');
            await fs.mkdir(path.dirname(target), { recursive: true });
            if (!inside(await fs.realpath(targetBase), await fs.realpath(path.dirname(target)))) throw new Error('An image folder points outside the destination.');
            const bytes = await fs.readFile(asset.file);
            const existing = await fs.readFile(target).catch(() => null);
            if (existing && !existing.equals(bytes)) throw new Error(`An image already exists at ${relative}. Choose another destination to avoid overwriting it.`);
            if (!existing) await fs.writeFile(target, bytes, { flag: 'wx' });
          }
        }
        file = selected;
      }
      await atomicWrite(file, tab.markdown);
      await autosaves.protectManualFile(file);
      opened.set(tab.id, file);
      recent = [file, ...recent.filter((p) => p !== file)].slice(0, 15);
      await atomicWrite(recentFile(), JSON.stringify(recent));
      return { path: file, title: path.basename(file), stamp: await fileStamp(file) };
    } catch (error) { return { error: String(error) }; }
  });
  bind('insert-image', async (id, dataUrl) => {
    const file = opened.get(id); if (!file) throw new Error('Save the document before inserting an image.');
    let bytes: Buffer, ext: string;
    if (dataUrl) {
      if (!safeText(dataUrl, 35_000_000)) throw new Error('Image is too large.');
      const match = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) throw new Error('Unsupported image format');
      bytes = Buffer.from(match[2], 'base64'); ext = match[1] === 'jpeg' ? '.jpg' : `.${match[1]}`;
    } else {
      const picked = await dialog.showOpenDialog(win, { filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] }], properties: ['openFile'] });
      if (picked.canceled) return null;
      if ((await fs.stat(picked.filePaths[0])).size > 25_000_000) throw new Error('Image exceeds 25 MB.');
      bytes = await fs.readFile(picked.filePaths[0]); ext = path.extname(picked.filePaths[0]).toLowerCase();
    }
    const folder = `${path.parse(file).name}.assets`;
    const target = path.join(path.dirname(file), folder);
    await fs.mkdir(target, { recursive: true });
    const name = `image-${randomUUID().slice(0, 12)}${ext}`;
    await atomicWrite(path.join(target, name), bytes);
    // Return a Markdown-safe URL while keeping the original directory name on disk.
    const encodedFolder = encodeURIComponent(folder).replace(/\(/g, '%28').replace(/\)/g, '%29');
    return `${encodedFolder}/${name}`;
  });
  bind('embed-image', async (id, source) => {
    if (!safeText(source, 35_000_000)) return null;
    if (/^data:image\/(png|jpeg|gif|webp|svg\+xml|avif);base64,[A-Za-z0-9+/=]+$/.test(source)) return source;
    // Remote images are resolved in the sandboxed renderer, never by a privileged network request.
    if (/^https?:/i.test(source)) return null;
    try { const asset = await localImage(id, source); return asset ? `data:${asset.mime};base64,${(await fs.readFile(asset.file)).toString('base64')}` : null; } catch { return null; }
  });
  bind('clipboard-write', async (data) => {
    if (!data || !safeText(data.text) || (data.html !== undefined && !safeText(data.html, 50_000_000))) throw new Error('Invalid clipboard data');
    // Windows can briefly hold the clipboard open during a renderer click. A
    // resolved native write is not sufficient evidence that the payload stuck.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (data.html) await clipboard.write([new ClipboardItem({ 'text/plain': data.text, 'text/html': data.html })]);
        else await clipboard.writeText(data.text);
        if (await clipboard.readText() === data.text) return;
      } catch (error) { if (attempt === 2) throw error; }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Windows clipboard is busy. Please try copying again.');
  });
  bind('clipboard-read', async () => { const text = await clipboard.readText(); let html = ''; for (const item of await clipboard.read()) if (item.types.includes('text/html')) { html = await (await item.getType('text/html')).text(); break; } return { text, html }; });
  bind('external', async (url) => { if (safeText(url, 10000) && /^(https?:|mailto:)/i.test(url)) await shell.openExternal(url); });
  bind('follow-link', async (id, relative) => {
    const file = opened.get(id); if (!file || !safeText(relative, 32000) || /^[a-z][a-z\d+.-]*:/i.test(relative)) return [];
    const target = path.resolve(path.dirname(file), decodeURIComponent(relative.split('#')[0]));
    if (!allowed.test(target) || !inside(path.dirname(file), target)) return [];
    if (!inside(await fs.realpath(path.dirname(file)), await fs.realpath(target))) return [];
    return readFiles([target]);
  });
  bind('export-file', async (format, title, content) => {
    if (!['html', 'pdf', 'mmd'].includes(format) || !safeText(content, format === 'mmd' ? maxDiagramChars : 80_000_000)) throw new Error('Invalid export');
    const result = await dialog.showSaveDialog(win, { defaultPath: `${String(title).replace(/\.(md|markdown|txt)$/i, '')}.${format}`, filters: [{ name: format === 'mmd' ? 'Mermaid' : format.toUpperCase(), extensions: [format] }] });
    if (result.canceled || !result.filePath) return { canceled: true };
    if (format !== 'pdf') await atomicWrite(result.filePath, content);
    else {
      const token = randomUUID(); printPages.set(token, content);
      const printWindow = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
      try {
        printWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        await printWindow.loadURL(`notesimple://print/${token}`);
        await atomicWrite(result.filePath, await printWindow.webContents.printToPDF({ printBackground: true, pageSize: 'A4', preferCSSPageSize: true, margins: { top: 0.55, bottom: 0.55, left: 0.55, right: 0.55 } }));
      } finally { printWindow.destroy(); printPages.delete(token); }
    }
    return { path: result.filePath };
  });
  await noteBridge.restore().catch((error) => console.error('NoteSimple could not start the local MCP bridge.', error));
  if (process.env.NOTESIMPLE_DEV_URL) await win.loadURL(process.env.NOTESIMPLE_DEV_URL);
  else await win.loadURL('notesimple://app/');
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => noteBridge?.stop());
