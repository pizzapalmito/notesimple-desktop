import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

export async function stagePython() {
  const root = path.resolve('flowfly-python');
  const local = path.join(root, 'output/build-env/Scripts/python.exe');
  const python = await fs.access(local).then(() => local, () => 'python');
  execFileSync(python, ['-m', 'unittest', 'discover', '-s', 'tests'], { cwd: root, stdio: 'inherit' });
  execFileSync(python, ['build_windows.py'], { cwd: root, stdio: 'inherit' });
  const { folder, files, version } = JSON.parse(await fs.readFile(path.join(root, 'output/package.json'), 'utf8'));
  const dest = path.resolve('.cache/editor-payload');
  await fs.mkdir(dest, { recursive: true });
  if (!files['MermaidEditor.exe'] || !files['editor-runtime/python312.dll']) throw Error('Incomplete editor build');
  for (const name of await fs.readdir(dest, { recursive: true })) {
    const entry = path.join(dest, name);
    if (!(await fs.lstat(entry)).isDirectory() && !files[name.replaceAll('\\', '/')]) {
      throw Error('Unexpected file in the Python staging directory: ' + name);
    }
  }
  for (const [name, expected] of Object.entries(files)) {
    const target = path.resolve(dest, name);
    if (!target.startsWith(dest + path.sep)) throw Error('Unexpected build path');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(folder, name), target);
    const digest = createHash('sha256').update(await fs.readFile(target)).digest('hex');
    if (digest !== expected) throw Error('Editor staging mismatch: ' + name);
  }
  console.log('Staged Mermaid Editor', version, Object.keys(files).length, 'files.');
  return files;
}
