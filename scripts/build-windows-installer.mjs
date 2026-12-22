import { execFileSync } from 'node:child_process';
import { open, readFile, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const builderManifestPath = require.resolve('app-builder-lib/package.json');
const builder = require(builderManifestPath);
if (builder.version !== '26.18.0') {
  throw new Error('Review the Windows upgrade integration before changing app-builder-lib.');
}

const templateDir = path.join(path.dirname(builderManifestPath), 'templates', 'nsis');
const sectionPath = path.join(templateDir, 'installSection.nsh');
const utilPath = path.join(templateDir, 'include', 'installUtil.nsh');
const lockPath = path.join(templateDir, '.notesimple-package-lock');
const lock = await open(lockPath, 'wx');

let section;
let util;

function replaceOnce(source, pattern, replacement) {
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) throw new Error('An expected NSIS template block changed.');
  return source.replace(pattern, replacement);
}

try {
  section = await readFile(sectionPath, 'utf8');
  util = await readFile(utilPath, 'utf8');
  // Keep the upstream installer entry point and uninstaller build. Substitute
  // only the stage that would otherwise run the registered uninstaller.
  const upgradeSection = replaceOnce(
    section,
    /^!insertmacro uninstallOldVersion SHELL_CONTEXT\r?\n[\s\S]*?^!insertmacro installApplicationFiles$/gm,
    '!insertmacro NoteSimpleInstallPayload',
  );

  // The new installer has no callers for the legacy uninstall routines.
  // Retain the file copy and shortcut utilities used by the standard template.
  const upgradeUtil = replaceOnce(
    replaceOnce(util, /^Function GetInQuotes\r?\n[\s\S]*?(?=^Var \/GLOBAL isTryToKeepShortcuts)/gm, ''),
    /^# https:\/\/nsis-dev\.github\.io\/NSIS-Forums\/html\/t-172971\.html\r?\n[\s\S]*$(?![\s\S])/gm,
    '',
  );

  await writeFile(sectionPath, upgradeSection);
  await writeFile(utilPath, upgradeUtil);

  const cliManifestPath = require.resolve('electron-builder/package.json');
  const cliManifest = require(cliManifestPath);
  const cli = path.resolve(path.dirname(cliManifestPath), cliManifest.bin['electron-builder']);
  const addon = process.argv.includes('--with-mcp') ? [
    '--config.directories.output=release/mcp',
    '--config.artifactName=NoteSimple-${version}-Windows-${arch}-MCP-Setup.${ext}',
  ] : [];
  execFileSync(process.execPath, [cli, '--win', 'nsis', '--x64', '--publish', 'never', ...addon], { stdio: 'inherit' });
} finally {
  try {
    if (section !== undefined && util !== undefined) {
      await Promise.all([writeFile(sectionPath, section), writeFile(utilPath, util)]);
    }
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}
