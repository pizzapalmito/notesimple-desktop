import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { build } from 'esbuild';
import './build.mjs';

// Keep the entire test isolated from real profiles and open notes.
const output = path.join(import.meta.dirname, 'dist');
const profile = await fs.mkdtemp(path.join(output, 'test-'));
const file = path.join(profile, 'bridge.cjs');
await build({ entryPoints: [path.join(import.meta.dirname, 'note-bridge.ts')], outfile: file,
  platform: 'node', bundle: true, format: 'cjs' });
const { NoteBridge } = createRequire(import.meta.url)(file);
const seen = [];
const bridge = new NoteBridge(profile, async request => {
  seen.push(request.tool);
  return { ok: true, data: { tabs: [{ title: 'Fixture' }] } };
});
const child = spawn(process.execPath, [path.join(output, 'notesimple-mcp.cjs')], {
  env: { ...process.env, NOTESIMPLE_PROFILE: profile }, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
});
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
let id = 0;
async function call(method, params) {
  send({ id: ++id, method, params });
  const { value, done } = await lines.next();
  assert(!done, 'MCP server closed early');
  const message = JSON.parse(value);
  assert.equal(message.id, id);
  assert(!message.error, message.error?.message);
  return message.result;
}
const list = () => call('tools/call', { name: 'list_tabs', arguments: {} });
const timer = setTimeout(() => child.kill(), 20000);
try {
  await bridge.restore();
  assert.equal(bridge.enabled, false);
  await call('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  send({ method: 'notifications/initialized' });
  assert.deepEqual((await call('tools/list', {})).tools.map(t => t.name).sort(),
    ['append_markdown', 'create_note', 'list_tabs', 'read_tab']);
  assert.equal((await list()).isError, true);
  await bridge.setEnabled(true);
  assert.equal((await list()).structuredContent.tabs[0].title, 'Fixture');
  await bridge.setEnabled(false);
  assert.equal((await list()).isError, true);
  assert.deepEqual(seen, ['list_tabs']);
  console.log('PASS: four tools, offline by default, local pipe round trip, disconnect.');
} finally {
  clearTimeout(timer);
  bridge.stop();
  child.stdin.end();
  child.kill();
  await fs.unlink(file);
  await fs.rmdir(profile);
}
