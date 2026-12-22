import { app, MessageChannelMain, type BrowserWindow } from 'electron';
import { NoteBridge } from './note-bridge';
import type { NoteReply, NoteRequest } from './note-bridge-protocol';

function dispatchNoteRequest(win: BrowserWindow, request: NoteRequest): Promise<NoteReply> {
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

export async function start(win: BrowserWindow, bind: (name: string, handler: (enabled: unknown) => unknown) => void) {
  const bridge = new NoteBridge(app.getPath('userData'), request => dispatchNoteRequest(win, request));
  bind('mcp-enabled', () => bridge.enabled);
  bind('set-mcp-enabled', enabled => {
    if (typeof enabled !== 'boolean') throw new Error('Invalid local MCP setting.');
    return bridge.setEnabled(enabled);
  });
  app.on('will-quit', () => bridge.stop());
  await bridge.restore().catch(error => console.error('Could not start the local MCP bridge.', error));
}
