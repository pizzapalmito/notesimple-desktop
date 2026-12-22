import { ipcRenderer } from 'electron';
import type { DesktopAPI } from '../../src/shared';

export const mcp: NonNullable<DesktopAPI['mcp']> = {
  enabled: () => ipcRenderer.invoke('mcp-enabled'),
  setEnabled: (enabled) => ipcRenderer.invoke('set-mcp-enabled', enabled),
  onRequest(callback) {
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
