import { stagePython } from './stage-python.mjs';
import { build } from 'esbuild';
import { build as viteBuild } from 'vite';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import * as checker from 'license-checker-rseidelsohn';
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit'], { stdio: 'inherit' });
execFileSync(process.execPath, ['scripts/icons.mjs'], { stdio: 'inherit' });
const withMcp = process.argv.includes('--with-mcp');
const define = {
  __WITH_MCP__: JSON.stringify(withMcp),
  __DRAWING_FILES__: JSON.stringify(await stagePython()),
};
await viteBuild({ define: { __WITH_MCP__: define.__WITH_MCP__ } });
for (const entry of ['main', 'preload']) {
  await build({ entryPoints: [`electron/${entry}.ts`], outfile: `dist-electron/${entry}.cjs`, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], define });
}
if (withMcp) await import('../addons/mcp/build.mjs');
const packages = await new Promise((resolve, reject) => checker.init({ start: process.cwd(), production: true, excludePrivatePackages: true }, (error, result) => error ? reject(error) : resolve(result)));
const notices = ['NoteSimple third-party notices', 'Dependencies are bundled into the application. Their original licenses follow.'];
for (const [name, info] of Object.entries(packages)) {
  notices.push(`\n${'='.repeat(72)}\n${name}\nLicense: ${info.licenses}\nRepository: ${info.repository ?? ''}\n`);
  if (info.licenseFile) { try { notices.push(await fs.readFile(info.licenseFile, 'utf8')); } catch { notices.push('See the package repository for license text.'); } }
}
await fs.writeFile('THIRD-PARTY-NOTICES.txt', notices.join('\n'));
console.log('Production assets, desktop entry points, icons and license notices are ready.');
