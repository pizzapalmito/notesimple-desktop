import { execFileSync } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

const compiler = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
await access(compiler).catch(() => { throw new Error('Building the Windows MCP launcher requires the Windows .NET Framework C# compiler.'); });
await mkdir('dist-electron', { recursive: true });
execFileSync(compiler, ['/nologo', '/target:winexe', '/platform:x64', '/optimize+',
  `/out:${path.resolve('dist-electron', 'NoteSimpleMcp.exe')}`, path.resolve('scripts', 'NoteSimpleMcp.cs')], { stdio: 'inherit' });
