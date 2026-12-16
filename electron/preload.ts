import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DesktopAPI } from '../src/shared';

const subscribe = (name: string, callback: (...args: any[]) => void) => {
  const handler = (_event: Electron.IpcRendererEvent, ...args: any[]) => callback(...args);
  ipcRenderer.on(name, handler);
  return () => ipcRenderer.removeListener(name, handler);
};
const api: DesktopAPI = {
  initialize: () => ipcRenderer.invoke('initialize'),
  open: () => ipcRenderer.invoke('open'),
  openRecent: (path) => ipcRenderer.invoke('open-recent', path),
  save: (tab, saveAs, overwrite) => ipcRenderer.invoke('save', tab, saveAs, overwrite),
  checkpoint: (session) => ipcRenderer.invoke('checkpoint', session),
  autosave: (tabs) => ipcRenderer.invoke('autosave', tabs),
  openAutosaves: () => ipcRenderer.invoke('open-autosaves'),
  async editFlowfly(source, onSave) {
    const handler = (event: Electron.IpcRendererEvent, url: string) => {
      const port = event.ports[0];
      try { onSave(url); port.postMessage(null); }
      catch (error) { port.postMessage(String(error)); }
      finally { port.close(); }
    };
    ipcRenderer.on('flowfly-save', handler);
    try { await ipcRenderer.invoke('edit-flowfly', source); }
    finally { ipcRenderer.removeListener('flowfly-save', handler); }
  },
  closeReady: () => ipcRenderer.send('close-ready'),
  confirmClose: (title) => ipcRenderer.invoke('confirm-close', title),
  checkFile: (id, stamp) => ipcRenderer.invoke('check-file', id, stamp),
  insertImage: (id, dataUrl) => ipcRenderer.invoke('insert-image', id, dataUrl),
  assetUrl: (id, relative) => `notesimple://asset/${encodeURIComponent(id)}/${encodeURIComponent(relative)}`,
  embedImage: (id, source) => ipcRenderer.invoke('embed-image', id, source),
  exportFile: (format, title, content) => ipcRenderer.invoke('export-file', format, title, content),
  clipboardWrite: (data) => ipcRenderer.invoke('clipboard-write', data),
  clipboardRead: () => ipcRenderer.invoke('clipboard-read'),
  external: (url) => ipcRenderer.invoke('external', url),
  followLink: (id, relative) => ipcRenderer.invoke('follow-link', id, relative),
  setTitle: (title) => ipcRenderer.send('set-title', title),
  onCommand: (callback) => subscribe('command', callback),
  onFiles: (callback) => subscribe('files', callback),
  onClose: (callback) => subscribe('close-request', callback),
  setMcpEnabled: (enabled) => ipcRenderer.invoke('set-mcp-enabled', enabled),
  onNoteRequest(callback) {
    const handler = (event: Electron.IpcRendererEvent, { request, deadline }: { request: Parameters<typeof callback>[0]; deadline: number }) => {
      const port = event.ports[0];
      if (!port) return;
      try { port.postMessage(callback(request, deadline)); }
      catch { port.postMessage({ ok: false, error: 'NoteSimple could not apply the request. Check the tab before retrying a write.' }); }
      finally { port.close(); }
    };
    ipcRenderer.on('note-bridge-request', handler);
    return () => ipcRenderer.removeListener('note-bridge-request', handler);
  },
};
contextBridge.exposeInMainWorld('desktop', api);
window.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('dragover', (event) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', (event) => {
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return;
    event.preventDefault();
    const paths = files.map((file) => webUtils.getPathForFile(file));
    ipcRenderer.invoke('open-drop', paths).catch(() => {});
  }, true);
});
