import { build } from 'esbuild';

await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: ['server.ts'], outfile: 'dist/notesimple-mcp.cjs',
  bundle: true, platform: 'node', format: 'cjs', target: 'node22',
});
