import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import type { IconName } from './iconData';
import { RichEditor, SourceEditor, type EditorHandle } from './Editor';
import { FlowchartTool } from './FlowchartTool';
import { checkNoteSize, diagramOffset, diagramTarget, type DiagramTarget } from './flowfly';
import { flowflyPrefix } from './shared';
import './flowfly.css';
import { blobDataUrl, makeStandalone, renderMarkdown, unsupportedReason, escapeHtml } from './markdown';
import { defaultPreferences, maxNoteChars, maxOpenTabs, noteReadPageChars, type DocumentTab, type Mode, type Preferences, type SessionData, type AutosaveStatus } from './shared';
import { welcomeMarkdown, guideMarkdown } from './welcome';

const newTab = (markdown = '', title = 'Untitled.md'): DocumentTab => ({ id: crypto.randomUUID(), path: null, title, markdown, saved: markdown, stamp: null, mode: 'rich', revision: 0 });
type InputRequest = { title: string; label: string; initial: string; accept: (value: string) => void };
type Decision = { title: string; message: string; buttons: string[]; resolve: (index: number) => void };

export default function App() {
  const [tabs, setTabs] = useState<DocumentTab[]>([]), [activeId, setActiveId] = useState('');
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [recent, setRecent] = useState<string[]>([]), [version, setVersion] = useState('');
  const [autosaveFolder, setAutosaveFolder] = useState('Documents\\NoteSimple');
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus | null>(null), [autosaveError, setAutosaveError] = useState('');
  const [ready, setReady] = useState(false), [menu, setMenu] = useState<string | null>(null);
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [mcpChanging, setMcpChanging] = useState(false);
  const [flowchartTarget, setFlowchartTarget] = useState<string | null>(null);
  const [settings, setSettings] = useState(false), [notification, setNotification] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState('');
  const [input, setInput] = useState<InputRequest | null>(null), [inputValue, setInputValue] = useState('');
  const [decision, setDecision] = useState<Decision | null>(null);
  const [findOpen, setFindOpen] = useState(false), [query, setQuery] = useState(''), [replacement, setReplacement] = useState('');
  const [readHtml, setReadHtml] = useState(''), [rendering, setRendering] = useState(false);
  const [systemDark, setSystemDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const editor = useRef<EditorHandle>(null), scroll = useRef<HTMLDivElement>(null);
  const toolsButton = useRef<HTMLButtonElement>(null), flowchartExport = useRef<HTMLButtonElement>(null);
  const noteVersions = useRef(new Map<string, { markdown: string; revision: string }>());
  const appendUndo = useRef(new Map<string, { before: string; after: string }>());
  const closingTabs = useRef(new Set<string>());
  const closingWindow = useRef(false);
  const flowflyTab = useRef<string | null>(null);
  const [flowflyOpen, setFlowflyOpen] = useState(false);
  const state = useRef<SessionData>({ tabs, activeId, preferences }); state.current = { tabs, activeId, preferences };
  const initialized = useRef(false), toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null), externalChecking = useRef(false);
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0];
  const dark = preferences.theme === 'dark' || (preferences.theme === 'system' && systemDark);
  const reason = useMemo(() => active ? unsupportedReason(active.markdown) : null, [active?.markdown]);
  const mode = reason && active?.mode === 'rich' ? 'source' : active?.mode ?? 'rich';
  const notify = useCallback((message: string) => { setNotification(message); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setNotification(''), 4500); }, []);
  const fail = useCallback((message: string) => setError(message), []);
  const ask = useCallback((title: string, message: string, buttons: string[]) => new Promise<number>((resolve) => setDecision({ title, message, buttons, resolve })), []);
  const updateTab = useCallback((id: string, patch: Partial<DocumentTab>) => {
    const next = state.current.tabs.map((tab) => tab.id === id ? { ...tab, ...patch } : tab);
    state.current = { ...state.current, tabs: next };
    setTabs(next);
  }, []);
  const autosaveNow = useCallback(async () => {
    try { const status = await window.desktop.autosave(state.current.tabs); setAutosaveStatus(status); setAutosaveError(''); return status; }
    catch (error) { setAutosaveError(String(error)); throw error; }
  }, []);
  const updatePreferences = (patch: Partial<Preferences>) => setPreferences((previous) => ({ ...previous, ...patch }));
  const addTab = useCallback((tab: DocumentTab) => { setTabs((previous) => [...previous, tab]); setActiveId(tab.id); setFindOpen(false); }, []);
  const mergeFiles = useCallback((files: DocumentTab[]) => {
    if (!files.length) return;
    setTabs((previous) => { const result = [...previous]; for (const file of files) if (!result.some((tab) => tab.path?.toLowerCase() === file.path?.toLowerCase())) result.push(file); return result; });
    const last = files.at(-1)!;
    setActiveId(state.current.tabs.find((tab) => tab.path?.toLowerCase() === last.path?.toLowerCase())?.id ?? last.id);
    setRecent((previous) => [...new Set([...files.map((file) => file.path!), ...previous])].slice(0, 15));
    setFindOpen(false);
  }, []);
  useEffect(() => {
    if (initialized.current) return; initialized.current = true;
    void window.desktop.initialize().then(({ session, files, recent, version, autosaveFolder, mcpEnabled }) => {
      let restored = session?.tabs?.filter((tab) => tab && typeof tab.id === 'string' && typeof tab.markdown === 'string' && typeof tab.saved === 'string' && typeof tab.title === 'string').map((tab) => ({ ...tab, mode: ['rich', 'source', 'read'].includes(tab.mode) ? tab.mode : 'rich' as Mode, revision: 0 })) ?? [];
      if (!restored.length && !files.length) restored = [newTab(welcomeMarkdown, 'Welcome.md')];
      for (const file of files) if (!restored.some((tab) => tab.path?.toLowerCase() === file.path?.toLowerCase())) restored.push(file);
      setTabs(restored); setActiveId(files.at(-1)?.id ?? (restored.some((tab) => tab.id === session?.activeId) ? session!.activeId : restored[0]?.id));
      setPreferences({ ...defaultPreferences, ...session?.preferences, zoom: Math.max(70, Math.min(180, session?.preferences?.zoom ?? 100)) });
      setRecent(recent); setVersion(version); setAutosaveFolder(autosaveFolder); setMcpEnabled(mcpEnabled); setReady(true);
    }).catch((error) => { fail(`Recovery could not be loaded: ${String(error)}`); const blank = newTab(); setTabs([blank]); setActiveId(blank.id); setReady(true); });
    return window.desktop.onFiles(mergeFiles);
  }, []);
  useEffect(() => { const media = matchMedia('(prefers-color-scheme: dark)'); const handler = () => setSystemDark(media.matches); media.addEventListener('change', handler); return () => media.removeEventListener('change', handler); }, []);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; document.documentElement.dataset.lispColor = String(preferences.lispColor); document.documentElement.dataset.pythonColor = String(preferences.pythonColor); }, [dark, preferences.lispColor, preferences.pythonColor]);
  useEffect(() => { if (active) window.desktop.setTitle(`${active.markdown !== active.saved ? '● ' : ''}${active.title} — NoteSimple`); }, [active?.title, active?.markdown, active?.saved]);
  useEffect(() => {
    if (!ready) return;
    const timeout = setTimeout(() => { void window.desktop.checkpoint(state.current).catch((error) => fail(`Recovery snapshot failed: ${String(error)}`)); }, 450);
    return () => clearTimeout(timeout);
  }, [tabs, activeId, preferences, ready]);
  useEffect(() => {
    if (!ready) return;
    let running = false;
    const tick = () => { if (running) return; running = true; void autosaveNow().catch(() => {}).finally(() => { running = false; }); };
    tick(); const timer = setInterval(tick, 2000); return () => clearInterval(timer);
  }, [ready, autosaveNow]);
  useEffect(() => window.desktop.onClose(() => {
    if (flowflyTab.current) { notify('Close Flowfly first so your last save reaches the note.'); return; }
    if (closingWindow.current) return;
    closingWindow.current = true;
    void Promise.all([window.desktop.checkpoint(state.current), autosaveNow()]).then(() => window.desktop.closeReady()).catch((error) => {
      closingWindow.current = false;
      fail(`Could not finish automatic saving. The window stayed open and your recovery session was retained: ${String(error)}`);
    });
  }), [autosaveNow]);
  const save = useCallback(async (tab: DocumentTab, saveAs = false): Promise<boolean> => {
    let result = await window.desktop.save(tab, saveAs);
    if (result.conflict) { const choice = await ask('The file changed outside NoteSimple', 'Your edits are still safe here. Save a separate copy, replace the disk version, or cancel.', ['Save a copy', 'Replace disk version', 'Cancel']); if (choice === 2) return false; result = await window.desktop.save(tab, choice === 0, choice === 1); }
    if (result.error) { fail(result.error); return false; }
    if (result.canceled || !result.path) return false;
    updateTab(tab.id, { path: result.path, title: result.title!, stamp: result.stamp!, saved: tab.markdown });
    setRecent((previous) => [result.path!, ...previous.filter((file) => file !== result.path)].slice(0, 15)); notify(`Saved ${result.title}`); return true;
  }, [ask, fail, notify, updateTab]);
  const closeTab = useCallback(async (id: string) => {
    if (flowflyTab.current === id) { notify('Close Flowfly before closing this note.'); return; }
    const tab = state.current.tabs.find((tab) => tab.id === id);
    if (!tab || closingTabs.current.has(id)) return;
    closingTabs.current.add(id);
    try {
      if (tab.markdown !== tab.saved) { const choice = await window.desktop.confirmClose(tab.title); if (choice === 'cancel' || (choice === 'save' && !await save(tab))) return; }
      try { await autosaveNow(); } catch (error) { fail(`The tab stayed open because its automatic copy could not be saved: ${String(error)}`); return; }
      const { tabs, activeId } = state.current;
      const remaining = tabs.filter((item) => item.id !== id);
      noteVersions.current.delete(id);
      appendUndo.current.delete(id);
      if (!remaining.length) remaining.push(newTab());
      const nextId = activeId === id ? remaining[Math.min(Math.max(0, tabs.findIndex((item) => item.id === id) - 1), remaining.length - 1)].id : activeId;
      state.current = { ...state.current, tabs: remaining, activeId: nextId };
      setTabs(remaining);
      setActiveId(nextId);
    } finally {
      closingTabs.current.delete(id);
    }
  }, [save, autosaveNow]);
  const undoBridgeAppend = useCallback(() => {
    const tab = state.current.tabs.find((item) => item.id === state.current.activeId);
    const lastAppend = tab && appendUndo.current.get(tab.id);
    if (!tab || !lastAppend || lastAppend.after !== tab.markdown) return false;
    appendUndo.current.delete(tab.id);
    updateTab(tab.id, { markdown: lastAppend.before, revision: tab.revision + 1 });
    return true;
  }, [updateTab]);
  useEffect(() => {
    if (!ready) return;
    return window.desktop.onNoteRequest((request, deadline) => {
      if (Date.now() >= deadline) return { ok: false, error: 'The NoteSimple request expired.' };
      if (closingWindow.current) return { ok: false, error: 'NoteSimple is closing. Open it again before using the bridge.' };
      const session = state.current;
      const describe = (tab: DocumentTab) => ({
        tab_id: tab.id, title: tab.title, active: tab.id === state.current.activeId,
        saved_file: tab.path !== null, modified: tab.markdown !== tab.saved,
      });
      const revision = (tab: DocumentTab) => {
        const previous = noteVersions.current.get(tab.id);
        if (previous?.markdown === tab.markdown) return previous.revision;
        const next = { markdown: tab.markdown, revision: crypto.randomUUID() };
        noteVersions.current.set(tab.id, next);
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
        setTabs(tabs);
        setActiveId(tab.id);
        setFindOpen(false);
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
      const useEditor = tab.id === session.activeId && tab.id === active?.id
        && (mode === 'source' || (mode === 'rich' && !unsupportedReason(markdown)));
      const appliedInEditor = useEditor && editor.current?.appendMarkdown(markdown, deadline);
      if (!appliedInEditor && Date.now() >= deadline) return { ok: false, error: 'The NoteSimple request expired.' };
      if (!appliedInEditor) appendUndo.current.set(tab.id, { before: tab.markdown, after: markdown });
      const next = { ...tab, markdown, revision: tab.revision + (appliedInEditor ? 0 : 1) };
      updateTab(tab.id, next);
      notify('Markdown appended through MCP');
      return { ok: true, data: { ...describe(next), revision: revision(next) } };
    });
  }, [ready, active?.id, mode, notify, updateTab]);
  const checkExternal = useCallback(async () => {
    if (!ready || externalChecking.current || busy || decision) return; externalChecking.current = true;
    try {
      for (const tab of state.current.tabs.filter((tab) => tab.path)) {
        const result = await window.desktop.checkFile(tab.id, tab.stamp);
        if (!result.changed) continue;
        if (result.missing) { updateTab(tab.id, { stamp: null }); notify(`${tab.title} is missing on disk. Your open copy is kept.`); continue; }
        if (state.current.tabs.find(item => item.id === tab.id)?.markdown === tab.saved) updateTab(tab.id, { markdown: result.markdown!, saved: result.markdown!, stamp: result.stamp!, revision: tab.revision + 1 });
        else { const choice = await ask('File changed outside NoteSimple', `${tab.title} also has unsaved edits here. Keep your edits or reload the disk version?`, ['Keep my edits', 'Reload from disk']); if (choice === 1) updateTab(tab.id, { markdown: result.markdown!, saved: result.markdown!, stamp: result.stamp!, revision: tab.revision + 1 }); }
      }
    } finally { externalChecking.current = false; }
  }, [ready, busy, decision, notify, ask]);
  useEffect(() => { window.addEventListener('focus', checkExternal); return () => window.removeEventListener('focus', checkExternal); }, [checkExternal]);
  useEffect(() => { if (ready) void checkExternal(); }, [ready]);
  useEffect(() => {
    if (mode !== 'read' || !active) return;
    let live = true; setRendering(true);
    void renderMarkdown(active.markdown, preferences, dark, active.id).then((html) => { if (live) { setReadHtml(html); setRendering(false); } }).catch((error) => { if (live) { fail(String(error)); setRendering(false); } });
    return () => { live = false; };
  }, [mode, active?.id, active?.markdown, preferences.lispColor, preferences.pythonColor, dark]);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = active?.scroll ?? 0; }, [active?.id, mode]);
  useEffect(() => { const click = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest('.menu-holder')) setMenu(null); }; document.addEventListener('mousedown', click); return () => document.removeEventListener('mousedown', click); }, []);
  useEffect(() => { const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !flowchartTarget) { setMenu(null); setSettings(false); setInput(null); if (decision) { decision.resolve(decision.buttons.length - 1); setDecision(null); } else setFindOpen(false); } }; document.addEventListener('keydown', escape); return () => document.removeEventListener('keydown', escape); }, [decision, flowchartTarget]);
  const setMode = (next: Mode) => { if (!active) return; updateTab(active.id, { mode: next, scroll: scroll.current?.scrollTop ?? 0 }); setMenu(null); if (next !== 'source') setFindOpen(false); };
  const promptValue = (title: string, label: string, initial: string, accept: (value: string) => void) => { setMenu(null); setInputValue(initial); setInput({ title, label, initial, accept }); };
  const insertImage = async () => {
    if (!active) return; setMenu(null);
    try { if (!active.path && !await save(active)) return; const source = await window.desktop.insertImage(active.id); if (source) editor.current?.insert(`![Image](${source})`); }
    catch (error) { fail(String(error)); }
  };
  const doExport = useCallback(async (format: 'pdf' | 'html' | 'copy') => {
    const tab = state.current.tabs.find((tab) => tab.id === state.current.activeId); if (!tab) return;
    setMenu(null); setBusy(format === 'copy' ? 'Preparing formatted copy…' : `Preparing ${format.toUpperCase()}…`);
    try {
      const exportDark = format === 'pdf' ? false : dark;
      const markup = await renderMarkdown(tab.markdown, state.current.preferences, exportDark, tab.id);
      const standalone = await makeStandalone(markup, tab.title, tab.id, exportDark);
      if (standalone.missing.length) { const choice = await ask('Some images could not be embedded', `These images will be replaced by placeholders:\n\n${standalone.missing.join('\n').slice(0, 2000)}`, ['Continue with placeholders', 'Cancel']); if (choice === 1) return; }
      if (format === 'copy') {
        const parsed = new DOMParser().parseFromString(standalone.html, 'text/html');
        await window.desktop.clipboardWrite(inlineClipboard(parsed.body.innerHTML)); notify('Formatted document copied');
      } else { const result = await window.desktop.exportFile(format, tab.title, standalone.html); if (result.path) notify(`Exported ${result.path}`); }
    } catch (error) { fail(`Export failed: ${String(error)}`); }
    finally { setBusy(''); }
  }, [dark, ask, notify]);
  const openFlowfly = useCallback(async (id: string, target: DiagramTarget | null) => {
    if (flowflyTab.current) { notify('Finish editing in the open Flowfly window first.'); return; }
    if (closingWindow.current || closingTabs.current.has(id)) return;
    flowflyTab.current = id;
    setFlowflyOpen(true);
    try {
      await window.desktop.editFlowfly(target?.source ?? null, source => {
        const session = state.current;
        const tab = session.tabs.find(item => item.id === id);
        if (!tab) throw new Error('The original note is no longer open.');
        if (session.activeId === id && tab.mode !== 'read' && editor.current) {
          editor.current.saveDiagram(target, source);
        } else {
          // Inactive tabs and Read mode have no mounted editor. Update only
          // the original note, retaining the surrounding Markdown verbatim.
          const text = tab.markdown;
          const pos = target ? diagramOffset(text, target) : text.length;
          const markdown = target
            ? text.slice(0, pos) + source + text.slice(pos + target.source.length)
            : text + '\n\n![Flowfly diagram](' + source + ')\n\n';
          checkNoteSize(markdown);
          if (!target) diagramOffset(markdown, { source, occurrence: 0, count: 1 });
          appendUndo.current.set(id, { before: text, after: markdown });
          updateTab(id, { markdown, revision: tab.revision + 1 });
        }
        notify(target ? 'Flowfly diagram updated' : 'Diagram inserted. Double-click it to edit in Flowfly.');
        target = { source, occurrence: 0, count: 1 };
      });
    } catch (error) { fail(String(error)); }
    finally { flowflyTab.current = null; setFlowflyOpen(false); }
  }, [notify, fail, updateTab]);
  const handleCommand = useCallback((command: string) => {
    if (flowchartTarget) {
      if (command === 'save') flowchartExport.current?.click();
      return;
    }
    const tab = state.current.tabs.find((tab) => tab.id === state.current.activeId);
    switch (command) {
      case 'new': addTab(newTab()); break;
      case 'open': void window.desktop.open().then(mergeFiles).catch((error) => fail(String(error))); break;
      case 'save': if (tab) void save(tab); break;
      case 'save-as': if (tab) void save(tab, true); break;
      case 'close-tab': if (tab) void closeTab(tab.id); break;
      case 'preferences': setSettings(true); break;
      case 'flowfly': if (tab) void openFlowfly(tab.id, null); break;
      case 'flowchart': if (tab) setFlowchartTarget(tab.id); break;
      case 'open-autosaves': void window.desktop.openAutosaves().catch((error) => fail(String(error))); break;
      case 'guide': addTab(newTab(guideMarkdown, 'Markdown guide.md')); break;
      case 'find': if (tab) { updateTab(tab.id, { mode: 'source' }); setFindOpen(true); } break;
      case 'copy-markdown': if (tab) { void window.desktop.clipboardWrite({ text: editor.current?.selectedMarkdown() || tab.markdown }); notify('Markdown copied'); } break;
      case 'copy-rich': void doExport('copy'); break;
      case 'export-pdf': void doExport('pdf'); break;
      case 'export-html': void doExport('html'); break;
      case 'paste-plain': void window.desktop.clipboardRead().then(({ text }) => editor.current?.insert(text, true)); break;
      case 'mode-rich': case 'mode-source': case 'mode-read': if (tab) { updateTab(tab.id, { mode: command.slice(5) as Mode }); if (command !== 'mode-source') setFindOpen(false); } break;
      case 'zoom-in': case 'zoom-out': case 'zoom-reset': setPreferences((previous) => ({ ...previous, zoom: command === 'zoom-reset' ? 100 : Math.max(70, Math.min(180, previous.zoom + (command === 'zoom-in' ? 10 : -10))) })); break;
    }
    setMenu(null);
  }, [save, closeTab, doExport, notify, flowchartTarget, openFlowfly]);
  useEffect(() => window.desktop.onCommand(handleCommand), [handleCommand]);
  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || input || decision || error || flowchartTarget) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey && event.target instanceof Element && event.target.closest('.rich-editor, .source-editor') && undoBridgeAppend()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const command = key === 's' ? (event.shiftKey ? 'save-as' : 'save') : key === 'n' ? 'new' : key === 'o' ? 'open' : key === 'w' ? 'close-tab' : key === 'f' ? 'find' : key === 'c' && event.shiftKey ? 'copy-markdown' : key === 'v' && event.shiftKey ? 'paste-plain' : ['=', '+'].includes(key) ? 'zoom-in' : key === '-' ? 'zoom-out' : key === '0' ? 'zoom-reset' : null;
      if (command) { event.preventDefault(); event.stopPropagation(); handleCommand(command); }
    };
    window.addEventListener('keydown', shortcuts, true); return () => window.removeEventListener('keydown', shortcuts, true);
  }, [handleCommand, input, decision, error, flowchartTarget, undoBridgeAppend]);
  useEffect(() => {
    const copy = (event: ClipboardEvent) => {
      const selection = window.getSelection(); if (!selection?.rangeCount || selection.isCollapsed) return;
      const parent = selection.getRangeAt(0).commonAncestorContainer;
      const element = parent.nodeType === Node.ELEMENT_NODE ? parent as Element : parent.parentElement;
      if (!element?.closest('.document')) return;
      const fragment = document.createElement('div'); fragment.append(selection.getRangeAt(0).cloneContents());
      event.preventDefault(); event.clipboardData?.setData('text/plain', selection.toString()); event.clipboardData?.setData('text/html', inlineClipboard(fragment.innerHTML).html);
    };
    document.addEventListener('copy', copy, true); return () => document.removeEventListener('copy', copy, true);
  }, []);
  const button = (name: IconName, title: string, action: () => void, disabled = false) => <button className="icon-button" title={title} aria-label={title} disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={action}><Icon name={name} /></button>;
  const menuAction = (label: string, command: string, shortcut?: string) => <button role="menuitem" onClick={() => handleCommand(command)}><span>{label}</span>{shortcut && <kbd>{shortcut}</kbd>}</button>;
  const formatting = (name: string, value?: string) => {
    if (name === 'undo' && undoBridgeAppend()) return;
    editor.current?.command(name, value);
  };
  const insert = (text: string) => { editor.current?.insert(text); setMenu(null); };
  const insertFlowchart = (source: string) => {
    const tab = state.current.tabs.find((item) => item.id === flowchartTarget);
    if (!tab || tab.id !== state.current.activeId || tab.id !== active?.id || mode === 'read' || !editor.current)
      return 'The original note is unavailable or is in Read mode.';
    const block = `\n\n\`\`\`mermaid\n${source}\`\`\`\n\n`;
    if (tab.markdown.length + block.length > maxNoteChars) return 'Inserting this flowchart would exceed the note size limit.';
    editor.current.insert(block);
    return null;
  };
  const closeFlowchart = (inserted: boolean) => {
    setFlowchartTarget(null);
    if (inserted) editor.current?.focus();
    else toolsButton.current?.focus();
  };
  const toggleMcp = async (enabled: boolean) => {
    setMcpChanging(true);
    try { setMcpEnabled(await window.desktop.setMcpEnabled(enabled)); }
    catch (error) { fail(`Could not change the local MCP setting: ${String(error)}`); }
    finally { setMcpChanging(false); }
  };
  const currentDirty = active && active.markdown !== active.saved;
  if (!ready || !active) return <div className="startup"><Icon name="file" size={36} /><p>Opening your notes…</p></div>;
  return <div className="app" style={{ '--document-scale': preferences.zoom / 100 } as React.CSSProperties}>
    <nav className="menubar" aria-label="Application menu">
      {['File', 'Edit', 'View', 'Tools', 'Help'].map((label) => <div className="menu-holder" key={label}>
        <button ref={label === 'Tools' ? toolsButton : undefined} className={`menu-trigger ${menu === label ? 'active' : ''}`} aria-haspopup="menu" aria-expanded={menu === label} onClick={() => setMenu(menu === label ? null : label)}>{label}</button>
        {menu === label && <div className="dropdown" role="menu">
          {label === 'File' && <>{menuAction('New note', 'new', 'Ctrl+N')}{menuAction('Open…', 'open', 'Ctrl+O')}{menuAction('Save', 'save', 'Ctrl+S')}{menuAction('Save As…', 'save-as', 'Ctrl+Shift+S')}<hr /><div className="menu-label">Recent files</div>{recent.length ? recent.slice(0, 7).map((file) => <button role="menuitem" key={file} title={file} onClick={() => { setMenu(null); void window.desktop.openRecent(file).then(mergeFiles); }}><span className="truncate">{file.split(/[\\/]/).at(-1)}</span></button>) : <div className="menu-empty">No recent files yet</div>}<hr />{menuAction('Export PDF…', 'export-pdf')}{menuAction('Export HTML…', 'export-html')}<hr />{menuAction('Close tab', 'close-tab', 'Ctrl+W')}</>}
          {label === 'Edit' && <><button onClick={() => { formatting('undo'); setMenu(null); }}>Undo <kbd>Ctrl+Z</kbd></button><button onClick={() => { formatting('redo'); setMenu(null); }}>Redo <kbd>Ctrl+Y</kbd></button><hr />{menuAction('Find / Replace…', 'find', 'Ctrl+F')}{menuAction('Paste as plain text', 'paste-plain', 'Ctrl+Shift+V')}{menuAction('Copy as Markdown', 'copy-markdown', 'Ctrl+Shift+C')}{menuAction('Copy formatted document', 'copy-rich')}</>}
          {label === 'View' && <>{(['rich', 'source', 'read'] as Mode[]).map((item) => <button key={item} role="menuitemradio" aria-checked={mode === item} onClick={() => setMode(item)}><span>{mode === item ? '✓ ' : ''}{item === 'rich' ? 'Rich text' : item === 'source' ? 'Markdown source' : 'Read'}</span></button>)}<hr /><div className="menu-label">Appearance</div>{(['system', 'light', 'dark'] as const).map((theme) => <button key={theme} role="menuitemradio" aria-checked={preferences.theme === theme} onClick={() => { updatePreferences({ theme }); setMenu(null); }}><span>{preferences.theme === theme ? '✓ ' : ''}{theme[0].toUpperCase() + theme.slice(1)}</span></button>)}<hr />{menuAction('Zoom in', 'zoom-in', 'Ctrl++')}{menuAction('Zoom out', 'zoom-out', 'Ctrl+−')}{menuAction('Reset zoom', 'zoom-reset', 'Ctrl+0')}</>}
          {label === 'Tools' && <>{menuAction('Flowfly…', 'flowfly')}{menuAction('Mermaid flowchart…', 'flowchart')}<hr /><div className="menu-label">Syntax coloring</div><button role="menuitemcheckbox" aria-checked={preferences.lispColor} onClick={() => updatePreferences({ lispColor: !preferences.lispColor })}><span className="check-slot">{preferences.lispColor && <Icon name="check" size={18} />}</span><span>AutoLISP / LISP</span></button><button role="menuitemcheckbox" aria-checked={preferences.pythonColor} onClick={() => updatePreferences({ pythonColor: !preferences.pythonColor })}><span className="check-slot">{preferences.pythonColor && <Icon name="check" size={18} />}</span><span>Python</span></button><hr /><div className="menu-label">Automatic copies · Every 2 seconds · 30 days</div>{menuAction('Open automatic saves', 'open-autosaves')}<hr />
            <button role="menuitemcheckbox" aria-label="Local MCP bridge" aria-checked={mcpEnabled} disabled={mcpChanging} onClick={() => void toggleMcp(!mcpEnabled)}><span className="check-slot" aria-hidden="true">{mcpEnabled && <Icon name="check" size={18} />}</span><span>Local MCP bridge</span><span className="menu-setting-state" aria-hidden="true">{mcpEnabled ? 'On' : 'Off'}</span></button>
            {menuAction('Preferences…', 'preferences')}</>}
          {label === 'Help' && <>{menuAction('Markdown guide', 'guide')}<button onClick={() => { setMenu(null); void ask('NoteSimple', `Version ${version}\n\nMarkdown notes for engineers.\nCreated by Liel R. · Apache 2.0`, ['Close']); }}>About NoteSimple</button></>}
        </div>}
      </div>)}
      <div className="menu-right">{busy && <span className="busy"><span className="spinner" />{busy}</span>}{button('search', 'Find / Replace', () => handleCommand('find'))}{button(dark ? 'moon' : 'sun', 'Toggle light or dark theme', () => updatePreferences({ theme: dark ? 'light' : 'dark' }))}</div>
    </nav>
    <div className="tabbar" role="tablist" aria-label="Documents">
      <div className="tabs">{tabs.map((tab) => <div className={`tab ${tab.id === active.id ? 'selected' : ''}`} key={tab.id} role="tab" aria-selected={tab.id === active.id} tabIndex={0} title={tab.path ?? 'Unsaved document'} onClick={() => { if (scroll.current) updateTab(active.id, { scroll: scroll.current.scrollTop }); setActiveId(tab.id); setFindOpen(false); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setActiveId(tab.id); }}><Icon name="file" size={16} /><span className="tab-title">{tab.title}</span>{tab.markdown !== tab.saved && <span className="dirty" aria-label="Unsaved changes" />}<button className="tab-close" title={`Close ${tab.title}`} aria-label={`Close ${tab.title}`} onClick={(event) => { event.stopPropagation(); void closeTab(tab.id); }}><Icon name="close" size={14} /></button></div>)}</div>
      {button('plus', 'New note', () => handleCommand('new'))}
    </div>
    <div className="toolbar" role="toolbar" aria-label="Document formatting">
      <div className="formatting" inert={mode === 'read'}>
        {button('undo', 'Undo', () => formatting('undo'))}{button('redo', 'Redo', () => formatting('redo'))}<span className="separator" />
        <select aria-label="Heading" defaultValue="0" onChange={(event) => { formatting('heading', event.target.value); event.target.value = '0'; }}><option value="0">Paragraph</option>{[1, 2, 3, 4, 5, 6].map((n) => <option value={n} key={n}>Heading {n}</option>)}</select>
        <span className="separator" />{button('bold', 'Bold', () => formatting('bold'))}{button('italic', 'Italic', () => formatting('italic'))}{button('strike', 'Strikethrough', () => formatting('strike'))}{button('link', 'Insert link', () => promptValue('Insert a link', 'URL (https://… or mailto:…)', 'https://', (url) => { if (!/^(https?:\/\/|mailto:)/i.test(url)) return fail('Enter an HTTPS, HTTP, or mailto link.'); const text = editor.current?.selected() || 'Link'; insert(`[${text}](${url.replace(/\)/g, '%29')})`); }))}
        <span className="separator" />{button('list', 'Bullet list', () => formatting('bullet'))}{button('ordered', 'Numbered list', () => formatting('ordered'))}
        {mode === 'rich' && <>{button('outdent', 'Decrease list indent', () => formatting('outdent'))}{button('indent', 'Increase list indent', () => formatting('indent'))}</>}
        <div className="menu-holder"><button className={`icon-button ${menu === 'Insert' ? 'active' : ''}`} aria-label="Insert block" title="Insert block" onClick={() => setMenu(menu === 'Insert' ? null : 'Insert')}><Icon name="plus" /><Icon name="chevron" size={12} /></button>{menu === 'Insert' && <div className="dropdown insert-menu" role="menu">{([
          ['table', 'Table', () => { mode === 'rich' ? formatting('table') : insert('\n| Column 1 | Column 2 |\n| --- | --- |\n| Text | Text |\n'); setMenu(null); }],
          ['task', 'Task list', () => insert('\n- [ ] Task\n')], ['image', 'Image…', insertImage],
          ['code', 'Python code', () => insert('\n```python\n# Your Python code\n```\n')], ['code', 'AutoLISP code', () => insert('\n```autolisp\n; Your LISP code\n```\n')],
          ['code', 'Code block', () => insert('\n```text\nYour code\n```\n')], ['math', 'Equation', () => insert('\n$$\nP = V \\times I\n$$\n')],
          ['diagram', 'Mermaid diagram', () => insert('\n```mermaid\nflowchart LR\n  A[Start] --> B[Finish]\n```\n')], ['quote', 'Quote', () => { formatting('quote'); setMenu(null); }],
        ] as [IconName, string, () => void][]).map(([icon, title, action]) => <button role="menuitem" key={title} onMouseDown={(event) => event.preventDefault()} onClick={action}><Icon name={icon} /><span>{title}</span></button>)}</div>}</div>
      </div>
      <div className="toolbar-right"><div className="mode-switch" aria-label="Editor mode">{(['rich', 'source', 'read'] as Mode[]).map((item) => <button key={item} className={mode === item ? 'selected' : ''} aria-pressed={mode === item} onClick={() => setMode(item)}>{item === 'rich' ? 'Rich text' : item === 'source' ? 'Source' : 'Read'}</button>)}</div><div className="menu-holder"><button className="export-button" disabled={!!busy} onClick={() => setMenu(menu === 'Export' ? null : 'Export')}><Icon name="export" size={17} />Export<Icon name="chevron" size={13} /></button>{menu === 'Export' && <div className="dropdown align-right" role="menu">{menuAction('Export PDF…', 'export-pdf')}{menuAction('Export standalone HTML…', 'export-html')}<hr />{menuAction('Copy formatted document', 'copy-rich')}{menuAction('Copy as Markdown', 'copy-markdown')}</div>}</div></div>
    </div>
    {reason && <div className="compatibility"><Icon name="file" size={16} /><span>{reason} Source editing preserves it. Read mode shows supported formatting.</span></div>}
    {findOpen && <div className="findbar"><Icon name="search" /><input autoFocus aria-label="Find text" placeholder="Find in Markdown source" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { const index = editor.current?.find(query, event.shiftKey); if (index === -1) notify('No matches'); } }} /><button disabled={!query} onClick={() => { if (editor.current?.find(query) === -1) notify('No matches'); }}>Next</button><input aria-label="Replace with" placeholder="Replace with" value={replacement} onChange={(event) => setReplacement(event.target.value)} /><button disabled={!query} onClick={() => notify(`${editor.current?.replace(query, replacement, false) ?? 0} replacement`)}>Replace</button><button disabled={!query} onClick={() => notify(`${editor.current?.replace(query, replacement, true) ?? 0} replacements`)}>All</button>{button('close', 'Close find', () => setFindOpen(false))}</div>}
    {flowflyOpen && <div className="flowfly-status" role="status">Flowfly is open. Press Ctrl+S in Flowfly to update this note, then close the drawing when finished.</div>}
    <main ref={scroll} className={`workspace ${mode === 'source' ? 'source-workspace' : ''}`}
      onLoadCapture={event => {
        const image = event.target;
        if (image instanceof HTMLImageElement && image.src.startsWith(flowflyPrefix)) {
          image.dataset.flowfly = 'true';
          image.title = 'Double-click to edit in Flowfly';
          image.tabIndex = 0;
          image.setAttribute('aria-label', 'Flowfly diagram. Press Enter to edit.');
        }
      }}
      onDoubleClickCapture={event => {
        const target = diagramTarget(event.currentTarget, event.target);
        if (target) { event.preventDefault(); event.stopPropagation(); void openFlowfly(active.id, target); }
      }}
      onKeyDownCapture={event => {
        if (event.key !== 'Enter') return;
        const target = diagramTarget(event.currentTarget, event.target);
        if (target) { event.preventDefault(); event.stopPropagation(); void openFlowfly(active.id, target); }
      }}
      onClick={(event) => {
      const target = event.target as HTMLElement;
      const copy = target.closest('.copy-code'); if (copy) { const text = copy.closest('.code-card')?.querySelector('code')?.textContent ?? ''; void window.desktop.clipboardWrite({ text: text.replace(/\n$/, '') }).then(() => notify('Code copied')).catch((error) => fail(String(error))); return; }
      const link = target.closest('a'); if (link) { event.preventDefault(); const href = link.getAttribute('href') ?? ''; if (href.startsWith('#')) document.getElementById(href.slice(1))?.scrollIntoView(); else if (/^(https?:|mailto:)/i.test(href)) void window.desktop.external(href); else void window.desktop.followLink(active.id, href).then(mergeFiles).catch((error) => fail(String(error))); }
    }}>
      {mode === 'rich' && <RichEditor key={`${active.id}-${active.revision}-rich`} ref={editor} tab={active} preferences={preferences} dark={dark} onChange={(markdown) => updateTab(active.id, { markdown })} onError={fail} />}
      {mode === 'source' && <SourceEditor key={`${active.id}-${active.revision}-source`} ref={editor} tab={active} preferences={preferences} dark={dark} onChange={(markdown) => updateTab(active.id, { markdown })} onError={fail} />}
      {mode === 'read' && (rendering ? <div className="render-loading"><span className="spinner" />Rendering your document…</div> : <article className="document reading" data-testid="reading" dangerouslySetInnerHTML={{ __html: readHtml }} />)}
    </main>
    <footer className="statusbar"><span title={active.path ?? 'Automatic copies are saved separately; Save chooses your original file.'} className="status-path"><span className={`status-dot ${currentDirty ? 'unsaved' : ''}`} />{active.path ?? 'Markdown · Untitled note'}</span><div><button className={`autosave-status ${autosaveError ? 'autosave-failed' : ''}`} title={autosaveError || `Automatic copies: ${autosaveFolder}\nSaved every 2 seconds; retained for 30 days after the last edit. Manual files are never deleted.`} onClick={() => autosaveError ? fail(autosaveError) : handleCommand('open-autosaves')}>{autosaveError ? 'Autosave needs attention' : autosaveStatus?.savedAt ? `Autosaved ${new Date(autosaveStatus.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Autosaving…'}</button><span>{currentDirty ? 'Edited' : 'Ready'}</span><span>UTF-8</span><span>Words: {active.markdown.trim() ? active.markdown.trim().split(/\s+/).length : 0}</span><button title="Reset zoom" onClick={() => updatePreferences({ zoom: 100 })}>{preferences.zoom}%</button></div></footer>
    {notification && <div className="toast" role="status"><Icon name="check" size={17} />{notification}</div>}
    <FlowchartTool open={flowchartTarget !== null} canInsert={flowchartTarget === active.id && mode !== 'read'}
      exportButton={flowchartExport} onDismiss={closeFlowchart} onInsert={insertFlowchart} />
    {settings && <div className="modal-backdrop" onMouseDown={() => setSettings(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="preferences-title" onMouseDown={(event) => event.stopPropagation()}><div className="modal-heading"><h2 id="preferences-title">Make yourself at home.</h2>{button('close', 'Close preferences', () => setSettings(false))}</div><p className="muted">A few choices, remembered for next time.</p><label className="settings-label">Appearance</label><div className="theme-options">{(['system', 'light', 'dark'] as const).map((theme) => <button key={theme} className={preferences.theme === theme ? 'selected' : ''} aria-pressed={preferences.theme === theme} onClick={() => updatePreferences({ theme })}><Icon name={theme === 'system' ? 'monitor' : theme === 'light' ? 'sun' : 'moon'} size={25} />{theme[0].toUpperCase() + theme.slice(1)}</button>)}</div><label className="settings-label">Syntax coloring</label><label className="setting-row"><span><strong>AutoLISP / LISP</strong><small>Functions, strings, comments and more</small></span><input type="checkbox" checked={preferences.lispColor} onChange={(event) => updatePreferences({ lispColor: event.target.checked })} /></label><label className="setting-row"><span><strong>Python</strong><small>Readable code in every document mode</small></span><input type="checkbox" checked={preferences.pythonColor} onChange={(event) => updatePreferences({ pythonColor: event.target.checked })} /></label><label className="setting-row"><span><strong>Local MCP bridge</strong><small>Let Codex work with open NoteSimple tabs</small></span><input type="checkbox" role="switch" aria-label="Local MCP bridge" checked={mcpEnabled} disabled={mcpChanging} onChange={(event) => void toggleMcp(event.target.checked)} /></label><label className="settings-label" htmlFor="zoom">Document zoom · {preferences.zoom}%</label><input id="zoom" type="range" min="70" max="180" step="10" value={preferences.zoom} onChange={(event) => updatePreferences({ zoom: Number(event.target.value) })} /><div className="modal-actions"><button className="primary" onClick={() => setSettings(false)}>Done</button></div><p className="settings-footnote">NoteSimple {version} · Everything stays on your computer.</p></section></div>}
    {input && <div className="modal-backdrop"><form className="modal small" role="dialog" aria-modal="true" onSubmit={(event) => { event.preventDefault(); input.accept(inputValue); setInput(null); }}><h2>{input.title}</h2><label>{input.label}<input autoFocus value={inputValue} onChange={(event) => setInputValue(event.target.value)} /></label><div className="modal-actions"><button type="button" onClick={() => setInput(null)}>Cancel</button><button className="primary" type="submit">Insert</button></div></form></div>}
    {decision && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true"><h2>{decision.title}</h2><p className="decision-message">{decision.message}</p><div className="modal-actions">{decision.buttons.map((label, index) => <button className={index === 0 ? 'primary' : ''} key={label} onClick={() => { decision.resolve(index); setDecision(null); }}>{label}</button>)}</div></section></div>}
    {error && <div className="modal-backdrop"><section className="modal" role="alertdialog" aria-modal="true"><h2>Something needs attention</h2><p className="decision-message">{error}</p><div className="modal-actions"><button className="primary" autoFocus onClick={() => setError('')}>Close</button></div></section></div>}
  </div>;
}

function inlineClipboard(html: string): { text: string; html: string } {
  const wrapper = document.createElement('article'); wrapper.className = 'document'; wrapper.innerHTML = html;
  wrapper.querySelectorAll('button,.code-tools,.tools,.language-picker').forEach((element) => element.remove());
  const holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:-100000px;top:0;width:850px;'; if (html.includes('milkdown-code-block')) { holder.className = 'rich-editor'; wrapper.classList.add('milkdown'); } holder.append(wrapper); document.body.append(holder);
  const properties = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'text-decoration', 'text-align', 'padding', 'border', 'border-collapse', 'white-space'];
  for (const element of [wrapper, ...wrapper.querySelectorAll<HTMLElement>('*')]) { if (!(element instanceof HTMLElement)) continue; const computed = getComputedStyle(element); const values = properties.map((property) => [property, computed.getPropertyValue(property)]); for (const [property, value] of values) element.style.setProperty(property, value); }
  const result = { text: wrapper.innerText, html: wrapper.outerHTML }; holder.remove(); return result;
}
