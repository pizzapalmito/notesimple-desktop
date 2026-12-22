import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { drawingMarker, drawingPrefix, maxNoteChars, svgDataPrefix } from '../src/shared';

// The release build embeds a manifest of the exact editor and runtime it ships.
declare const __DRAWING_FILES__: Record<string, string> | null;
const inventory = typeof __DRAWING_FILES__ === 'undefined' ? null : __DRAWING_FILES__;

const blank = '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

async function readDrawing(file: string) {
  if ((await fs.stat(file)).size > maxNoteChars) throw new Error('The diagram exceeds the note size limit.');
  return fs.readFile(file);
}

type Runtime = string | { python: string; entry: string };

function launch(exe: string, drawing: string, prefix: string[] = []) {
  // Keep ephemeral working paths out of the standalone app's recent files.
  const child = spawn(exe, [...prefix, drawing], {
    stdio: 'ignore', env: { ...process.env, APPDATA: path.dirname(path.dirname(drawing)) },
  });
  return new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('Mermaid Editor exited unexpectedly.')));
  });
}

// The renderer supplies image data only. All paths, arguments and the executable
// are controlled here. Mermaid Editor itself reads the embedded multi-page document.
export async function editDrawing(runtime: Runtime, folder: string, source: string | null,
  apply: (url: string) => Promise<void>, open = launch) {
  if (source !== null && (typeof source !== 'string' || source.length > maxNoteChars ||
    !source.startsWith(drawingPrefix) || !/^[A-Za-z0-9+/]+={0,2}$/.test(source.slice(svgDataPrefix.length))))
    throw new Error('This is not an editable NoteSimple drawing.');
  const exe = typeof runtime === 'string' ? runtime : runtime.python;
  const prefix = typeof runtime === 'string' ? [] : [runtime.entry];
  if (typeof runtime === 'string') {
    if (!inventory?.[path.basename(exe)]) throw new Error('Mermaid Editor is missing or has changed. Reinstall NoteSimple.');
    for (const [file, expected] of Object.entries(inventory)) {
      const hash = await fs.readFile(path.join(path.dirname(exe), file))
        .then(bytes => createHash('sha256').update(bytes).digest('hex'), () => '');
      if (hash !== expected) throw new Error('Mermaid Editor is missing or has changed. Reinstall NoteSimple to restore it.');
    }
  } else {
    if (!path.isAbsolute(exe) || !path.isAbsolute(runtime.entry)) throw new Error('Expected absolute development paths.');
    await Promise.all([fs.access(exe), fs.access(runtime.entry)]);
  }
  await fs.mkdir(folder, { recursive: true });
  const dir = await fs.mkdtemp(path.join(folder, 'drawing-'));
  const drawing = path.join(dir, 'NoteSimple.drawio');
  const snapshot = path.join(dir, 'preview.drawio');
  const svg = path.join(dir, 'preview.svg');
  const convert = (input: string, output: string, ...options: string[]) =>
    promisify(execFile)(exe, [...prefix, '--export', input, '--output', output, ...options], { windowsHide: true, timeout: 30000 });
  let recover = false;
  try {
    if (source) {
      const bytes = Buffer.from(source.slice(svgDataPrefix.length), 'base64');
      await fs.writeFile(svg, bytes.subarray(drawingMarker.length));
      await convert(svg, drawing).catch(() => { throw new Error('Mermaid Editor could not read the embedded diagram.'); });
    } else await fs.writeFile(drawing, blank);
    let previous = await readDrawing(drawing);
    let closed = false;
    let failure: unknown;
    const exit = open(exe, drawing, prefix).catch(error => { failure = error; }).finally(() => { closed = true; });
    // Mermaid Editor replaces files atomically. Read the final save even if the user
    // closes the editor immediately, and export an immutable snapshot per save.
    do {
      if (!closed) await delay(500);
      const final = closed;
      try {
        const current = await readDrawing(drawing);
        if (!previous.equals(current)) {
          await fs.writeFile(snapshot, current);
          await convert(snapshot, svg, '--embed-diagram', '--border', '12');
          // XML declarations are only valid at byte zero. The marker precedes
          // the SVG, so omit Mermaid Editor's optional UTF-8 declaration.
          const preview = (await readDrawing(svg)).toString('utf8').replace(/^<\?xml[^?]*\?>\s*/, '');
          if (!preview.startsWith('<svg ') || !preview.includes(' content="')) throw new Error('Mermaid Editor did not embed the drawing.');
          // Separate images remain independently editable even when identical.
          const url = svgDataPrefix + Buffer.from(drawingMarker + preview + '<!--' + randomUUID() + '-->').toString('base64');
          if (url.length > maxNoteChars) throw new Error('The diagram exceeds the note size limit.');
          await apply(url);
          previous = current;
        }
      } catch (error) {
        // An unacknowledged save must never be discarded, or applied to a
        // different image on a later retry.
        recover = true;
        await exit;
        throw new Error(String(error) + ' Your drawing is available at ' + drawing);
      }
      if (final) break;
    } while (true);
    if (failure) throw failure;
  } finally {
    if (!recover) {
      for (const file of [drawing, snapshot, svg]) await fs.rm(file, { force: true }).catch(() => {});
      await fs.rmdir(dir).catch(() => {});
    }
  }
}
