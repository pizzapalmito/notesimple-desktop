import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { atomicWrite, inside } from './storage';

export interface AutosaveDocument { id: string; title: string; markdown: string; path?: string | null }
interface Entry { file: string; hash: string; editedAt: number; title: string; source: string | null }
interface Index { version: 1; entries: Record<string, Entry> }
const retentionMs = 30 * 24 * 60 * 60 * 1000;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/** Owns only files explicitly recorded in its index; ordinary Documents files are never pruned. */
export class AutosaveStore {
  private queue: Promise<unknown> = Promise.resolve();
  private index: Index | null = null;
  private verified = new Set<string>();
  private lastCleanup = 0;
  constructor(readonly folder: string, private now: () => number = Date.now) {}

  save(documents: AutosaveDocument[]) {
    const snapshot = documents.map((document) => ({ ...document }));
    const operation = this.queue.catch(() => {}).then(() => this.write(snapshot));
    this.queue = operation;
    return operation;
  }
  /** A successful explicit Save makes this a manual file, outside expiration. */
  protectManualFile(file: string) {
    if (!inside(this.folder, file)) return Promise.resolve();
    const operation = this.queue.catch(() => {}).then(async () => {
      await this.load();
      const normalized = (value: string) => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
      const next: Index = { version: 1, entries: { ...this.index!.entries } };
      let changed = false;
      for (const [id, entry] of Object.entries(next.entries)) if (normalized(this.target(entry.file)) === normalized(file)) { delete next.entries[id]; this.verified.delete(id); changed = true; }
      if (changed) { await atomicWrite(path.join(this.folder, '.notesimple-autosaves.json'), JSON.stringify(next, null, 2)); this.index = next; }
    });
    this.queue = operation; return operation;
  }
  private target(file: string) {
    const target = path.resolve(this.folder, file);
    if (!file || path.basename(file) !== file || !/\.(md|markdown|txt)$/i.test(file) || !inside(this.folder, target)) throw new Error('Invalid automatic-save filename.');
    return target;
  }
  private async diskHash(file: string) {
    try { const target = this.target(file); const stat = await fs.lstat(target); if (!stat.isFile() || stat.isSymbolicLink()) return 'modified'; return hash(await fs.readFile(target, 'utf8')); }
    catch (error: any) { if (error.code === 'ENOENT') return null; throw error; }
  }
  private async load() {
    await fs.mkdir(this.folder, { recursive: true });
    if (this.index) return;
    try {
      const data = JSON.parse(await fs.readFile(path.join(this.folder, '.notesimple-autosaves.json'), 'utf8'));
      if (data.version !== 1 || !data.entries || Array.isArray(data.entries) || typeof data.entries !== 'object') throw new Error('The automatic-save index is invalid. Existing files were left untouched.');
      for (const entry of Object.values(data.entries) as Entry[]) {
        this.target(entry.file);
        if (!Number.isFinite(entry.editedAt) || !/^[a-f\d]{64}$/.test(entry.hash)) throw new Error('The automatic-save index is invalid. Existing files were left untouched.');
      }
      this.index = data;
    } catch (error: any) { if (error.code === 'ENOENT') this.index = { version: 1, entries: {} }; else throw error; }
  }
  private async write(documents: AutosaveDocument[]) {
    if (documents.length > 100) throw new Error('Too many automatic-save documents.');
    for (const doc of documents) if (!doc || !/^[a-z\d_-]{8,100}$/i.test(doc.id) || typeof doc.title !== 'string' || typeof doc.markdown !== 'string' || doc.markdown.length > 20_000_000) throw new Error('Invalid automatic-save document.');
    await this.load();
    // Clone before mutation: an interrupted index write must not advance the committed in-memory state.
    const next: Index = { version: 1, entries: { ...this.index!.entries } };
    const now = this.now();
    let changed = false, lastSavedAt = 0;
    for (const doc of documents) {
      const digest = hash(doc.markdown);
      let entry = next.entries[doc.id];
      const source = typeof doc.path === 'string' ? doc.path : null;
      if (entry && entry.hash === digest && this.verified.has(doc.id)) {
        if (entry.title !== doc.title || entry.source !== source) { entry = next.entries[doc.id] = { ...entry, title: doc.title, source }; changed = true; }
        lastSavedAt = Math.max(lastSavedAt, entry.editedAt); continue;
      }
      const currentHash = entry ? await this.diskHash(entry.file) : null;
      if (!entry || (currentHash !== null && currentHash !== entry.hash)) {
        const extension = /\.(txt|markdown)$/i.exec(doc.title)?.[0].toLowerCase() ?? '.md';
        const stem = doc.title.replace(/\.(md|markdown|txt)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 60) || 'Untitled';
        let file = `${stem}--${doc.id}${extension}`;
        while (await fs.lstat(this.target(file)).then(() => true, () => false)) file = `${stem}--${doc.id}-${randomUUID().slice(0, 8)}${extension}`;
        entry = { file, hash: '', editedAt: now, title: doc.title, source };
      }
      if (currentHash !== digest || entry.hash !== digest) {
        await atomicWrite(this.target(entry.file), doc.markdown);
        entry = { ...entry, hash: digest, editedAt: now, title: doc.title, source };
        changed = true;
      }
      next.entries[doc.id] = entry;
      this.verified.add(doc.id);
      lastSavedAt = Math.max(lastSavedAt, entry.editedAt);
    }
    if (!this.lastCleanup || now - this.lastCleanup >= 60 * 60 * 1000) {
      const open = new Set(documents.map((doc) => doc.id));
      for (const [id, entry] of Object.entries(next.entries)) {
        if (open.has(id) || now - entry.editedAt < retentionMs) continue;
        const digest = await this.diskHash(entry.file);
        // If the user edited an automatic copy, it becomes their file and is retained.
        if (digest === entry.hash) await fs.unlink(this.target(entry.file));
        delete next.entries[id]; this.verified.delete(id); changed = true;
      }
      this.lastCleanup = now;
    }
    if (changed || !await fs.stat(path.join(this.folder, '.notesimple-autosaves.json')).then(() => true, () => false)) await atomicWrite(path.join(this.folder, '.notesimple-autosaves.json'), JSON.stringify(next, null, 2));
    this.index = next;
    return { folder: this.folder, savedAt: lastSavedAt, files: documents.length, retentionDays: 30 };
  }
}
