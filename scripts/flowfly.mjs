import { readFile, copyFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import pin from '../src/flowfly-version.json' with { type: 'json' };

const output = path.resolve('dist-electron/Flowfly.exe');
const installed = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, 'Programs', 'NoteSimple', 'resources', 'Flowfly.exe')
  : undefined;
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const source = process.env.FLOWFLY_EXE || installed;
const required = process.argv.includes('--require') || !!process.env.FLOWFLY_EXE;
const available = source && await hash(source).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});

if (available === pin.flowflySha256) {
  await mkdir(path.dirname(output), { recursive: true });
  if (path.resolve(source) !== output) await copyFile(source, output);
} else if (process.env.FLOWFLY_EXE || (await hash(output).catch(() => '')) !== pin.flowflySha256) {
  const msg = 'Flowfly 0.2.0-alpha.2 requires the pinned Windows executable. Set FLOWFLY_EXE to its path.';
  if (required) throw new Error(msg);
  console.warn(msg + ' Continuing without native diagram editing.');
}
if (required && await hash(output) !== pin.flowflySha256) throw new Error('Flowfly checksum mismatch.');
