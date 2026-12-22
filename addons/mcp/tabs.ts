import type { RefObject } from 'react';
import type { EditorHandle } from '../../src/Editor';
import { unsupportedReason } from '../../src/markdown';
import { maxNoteChars, maxOpenTabs, noteReadPageChars, type DocumentTab, type Mode, type SessionData } from '../../src/shared';

interface Context {
  state: RefObject<SessionData>;
  closingWindow: RefObject<boolean>;
  closingTabs: RefObject<Set<string>>;
  appendUndo: RefObject<Map<string, { before: string; after: string }>>;
  editor: RefObject<EditorHandle | null>;
  activeId?: string;
  mode: Mode;
  newTab(markdown: string, title: string): DocumentTab;
  addTab(tab: DocumentTab): void;
  updateTab(id: string, patch: Partial<DocumentTab>): void;
  notify(message: string): void;
}

// Revisions follow the open tab, even when React remounts the editor.
const noteVersions = new Map<string, { markdown: string; revision: string }>();
export function forgetTab(id: string) { noteVersions.delete(id); }

export function connectTabs({ state, closingWindow, closingTabs, appendUndo, editor, activeId, mode, newTab, addTab, updateTab, notify }: Context) {
  return window.desktop.mcp?.onRequest((request, deadline) => {
    if (Date.now() >= deadline) return { ok: false, error: 'The NoteSimple request expired.' };
    if (closingWindow.current) return { ok: false, error: 'NoteSimple is closing. Open it again before using the bridge.' };
    const session = state.current;
    const describe = (tab: DocumentTab) => ({
      tab_id: tab.id, title: tab.title, active: tab.id === state.current.activeId,
      saved_file: tab.path !== null, modified: tab.markdown !== tab.saved,
    });
    const revision = (tab: DocumentTab) => {
      const previous = noteVersions.get(tab.id);
      if (previous?.markdown === tab.markdown) return previous.revision;
      const next = { markdown: tab.markdown, revision: crypto.randomUUID() };
      noteVersions.set(tab.id, next);
      return next.revision;
    };
    if (request.tool === 'list_tabs') return { ok: true, data: { tabs: session.tabs.map(describe) } };
    if (request.tool === 'create_note') {
      if (session.tabs.length >= maxOpenTabs) return { ok: false, error: 'Close an open tab before creating another note.' };
      const title = request.title ?? 'Untitled.md';
      const tab = newTab('', /\.(md|markdown|txt)$/i.test(title) ? title : title + '.md');
      tab.markdown = request.markdown ?? '';
      const tabs = [...session.tabs, tab];
      state.current = { ...session, tabs, activeId: tab.id };
      addTab(tab);
      notify('Note created through MCP');
      return { ok: true, data: { ...describe(tab), revision: revision(tab) } };
    }
    const tab = session.tabs.find((item) => item.id === request.tab_id);
    if (!tab) return { ok: false, error: 'That NoteSimple tab is no longer open. List the open tabs to select a target.' };
    if (request.tool === 'read_tab') {
      const offset = request.offset ?? 0;
      let end = Math.min(tab.markdown.length, offset + noteReadPageChars);
      if (/[\uDC00-\uDFFF]/.test(tab.markdown.charAt(end))) end--;
      return { ok: true, data: {
        ...describe(tab), revision: revision(tab), markdown: tab.markdown.slice(offset, end),
        next_offset: end < tab.markdown.length ? end : null,
      } };
    }
    if (revision(tab) !== request.expected_revision) {
      return { ok: false, error: 'The note changed after it was read. Read the tab again before appending.' };
    }
    if (closingTabs.current.has(tab.id)) return { ok: false, error: 'That tab is closing. Wait for NoteSimple to finish before editing it.' };
    const newline = tab.markdown.includes('\r\n') ? '\r\n' : '\n';
    const separator = !tab.markdown || /(?:\r?\n){2}$/.test(tab.markdown) ? '' : tab.markdown.endsWith('\n') ? newline : newline.repeat(2);
    const markdown = tab.markdown + separator + request.markdown;
    if (markdown.length > maxNoteChars) return { ok: false, error: 'This append would exceed NoteSimple’s document limit.' };
    const useEditor = tab.id === session.activeId && tab.id === activeId
      && (mode === 'source' || (mode === 'rich' && !unsupportedReason(markdown)));
    const appliedInEditor = useEditor && editor.current?.appendMarkdown(markdown, deadline);
    if (!appliedInEditor && Date.now() >= deadline) return { ok: false, error: 'The NoteSimple request expired.' };
    if (!appliedInEditor) appendUndo.current.set(tab.id, { before: tab.markdown, after: markdown });
    const next = { ...tab, markdown, revision: tab.revision + (appliedInEditor ? 0 : 1) };
    updateTab(tab.id, next);
    notify('Markdown appended through MCP');
    return { ok: true, data: { ...describe(next), revision: revision(next) } };
  });
}
