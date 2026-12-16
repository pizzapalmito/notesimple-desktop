import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export async function atomicWrite(target: string, content: string | Buffer) {
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temp, 'wx');
    try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temp, target);
  } finally { await fs.rm(temp, { force: true }).catch(() => {}); }
}
export async function fileStamp(target: string) {
  const stat = await fs.stat(target);
  return `${stat.mtimeMs}:${stat.size}`;
}
export function inside(base: string, candidate: string) {
  const relative = path.relative(path.resolve(base), path.resolve(candidate));
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}
