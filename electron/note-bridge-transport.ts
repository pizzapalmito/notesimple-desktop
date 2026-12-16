import type { Socket } from 'node:net';

export function readFrame(socket: Socket, maxBytes: number, timeoutMs: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let length = 0;
    const timer = setTimeout(() => finish(new Error('NoteSimple did not respond in time.')), timeoutMs);
    function finish(error?: Error, value?: unknown) {
      clearTimeout(timer);
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
      if (error) reject(error);
      else resolve(value);
    }
    function onError() { finish(new Error('Could not connect to NoteSimple.')); }
    function onClose() { finish(new Error('NoteSimple closed the connection.')); }
    function onData(chunk: Buffer) {
      const newline = chunk.indexOf(10);
      const part = newline < 0 ? chunk : chunk.subarray(0, newline);
      length += part.length;
      if (length > maxBytes) { finish(new Error('NoteSimple bridge message exceeded its size limit.')); return; }
      chunks.push(part);
      if (newline < 0) return;
      try { finish(undefined, JSON.parse(Buffer.concat(chunks, length).toString('utf8'))); }
      catch { finish(new Error('Invalid message from the NoteSimple bridge.')); }
    }
    socket.on('data', onData);
    socket.once('error', onError);
    socket.once('close', onClose);
  });
}
