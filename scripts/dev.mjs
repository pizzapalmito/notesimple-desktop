import { createServer } from 'vite';
import { build } from 'esbuild';
import { spawn, execFileSync } from 'node:child_process';
import electron from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
const local = path.resolve('flowfly-python/output/build-env/Scripts/python.exe');
const command = await fs.access(local).then(() => local, () => 'python');
const python = execFileSync(command, ['-c', 'import sys, PyQt6.QtSvg; print(sys.executable)'], { encoding: 'utf8' }).trim();
const windowed = path.join(path.dirname(python), 'pythonw.exe');
process.env.NOTESIMPLE_EDITOR_PYTHON = process.platform === 'win32' && await fs.access(windowed).then(() => true, () => false)
  ? windowed : python;
process.env.NOTESIMPLE_TEST_DATA ??= path.resolve('flowfly-python/output/notesimple-profile');
await fs.mkdir(path.join(process.env.NOTESIMPLE_TEST_DATA, 'Documents'), { recursive: true });
if (!await fs.stat('assets/app.ico').then(() => true, () => false)) await import('./icons.mjs');
for (const name of ['main', 'preload']) await build({ entryPoints: [`electron/${name}.ts`], outfile: `dist-electron/${name}.cjs`, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], define: { __WITH_MCP__: 'false' } });
const server = await createServer({ define: { __WITH_MCP__: 'false' } }); await server.listen();
const child = spawn(electron, ['.'], { env: { ...process.env, NOTESIMPLE_DEV_URL: server.resolvedUrls.local[0] }, stdio: 'inherit', windowsHide: true });
child.on('exit', async (code) => { await server.close(); process.exit(code ?? 0); });
