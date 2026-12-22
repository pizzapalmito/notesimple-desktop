import type { NoteReply, NoteRequest } from '../addons/mcp/note-bridge-protocol';

export const maxNoteChars = 20_000_000;
export const svgDataPrefix = 'data:image/svg+xml;base64,';
// Serialized prefix shared with older notes. Changing it would break double-click editing.
export const drawingMarker = '<!-- NoteSimple Flowfly v1 -->';
export const drawingPrefix = svgDataPrefix + btoa(drawingMarker);
export const maxDiagramChars = 100_000;
export const maxOpenTabs = 100;
export const noteReadPageChars = 32_000;

export type Mode = 'rich' | 'source' | 'read';
export interface Preferences {
  theme: 'system' | 'light' | 'dark';
  lispColor: boolean;
  pythonColor: boolean;
  zoom: number;
}
export const defaultPreferences: Preferences = { theme: 'system', lispColor: true, pythonColor: true, zoom: 100 };
export interface DocumentTab {
  id: string;
  path: string | null;
  title: string;
  markdown: string;
  saved: string;
  stamp: string | null;
  mode: Mode;
  revision: number;
  scroll?: number;
}
export interface SessionData { tabs: DocumentTab[]; activeId: string; preferences: Preferences }
export interface SaveResult { canceled?: boolean; conflict?: boolean; error?: string; path?: string; title?: string; stamp?: string }
export interface AutosaveStatus { folder: string; savedAt: number; files: number; retentionDays: number }
export interface DesktopAPI {
  initialize(): Promise<{ session: SessionData | null; files: DocumentTab[]; recent: string[]; version: string; autosaveFolder: string }>;
  open(): Promise<DocumentTab[]>;
  openRecent(path: string): Promise<DocumentTab[]>;
  save(tab: DocumentTab, saveAs?: boolean, overwrite?: boolean): Promise<SaveResult>;
  checkpoint(session: SessionData): Promise<void>;
  autosave(tabs: DocumentTab[]): Promise<AutosaveStatus>;
  openAutosaves(): Promise<void>;
  editDrawing(source: string | null, onSave: (source: string) => void): Promise<void>;
  closeReady(): void;
  confirmClose(title: string): Promise<'save' | 'discard' | 'cancel'>;
  checkFile(id: string, stamp: string | null): Promise<{ changed: boolean; missing?: boolean; markdown?: string; stamp?: string }>;
  /** Copies an image beside the note and returns its URL-encoded relative path. */
  insertImage(id: string, dataUrl?: string): Promise<string | null>;
  assetUrl(id: string, relative: string): string;
  embedImage(id: string, source: string): Promise<string | null>;
  exportFile(format: 'pdf' | 'html' | 'mmd', title: string, content: string): Promise<{ canceled?: boolean; path?: string }>;
  clipboardWrite(data: { text: string; html?: string }): Promise<void>;
  clipboardRead(): Promise<{ text: string; html: string }>;
  external(url: string): Promise<void>;
  followLink(id: string, relative: string): Promise<DocumentTab[]>;
  setTitle(title: string): void;
  onCommand(callback: (command: string) => void): () => void;
  onFiles(callback: (files: DocumentTab[]) => void): () => void;
  onClose(callback: () => void): () => void;
  mcp?: {
    enabled(): Promise<boolean>;
    setEnabled(enabled: boolean): Promise<boolean>;
    onRequest(callback: (request: NoteRequest, deadline: number) => NoteReply): () => void;
  };
}
declare global { interface Window { desktop: DesktopAPI } }
