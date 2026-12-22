import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Crepe } from '@milkdown/crepe';
import { editorViewCtx, editorViewOptionsCtx, parserCtx, serializerCtx, EditorStatus } from '@milkdown/kit/core';
import { callCommand, insert, $prose } from '@milkdown/kit/utils';
import { Plugin } from '@milkdown/kit/prose/state';
import { toggleStrongCommand, toggleEmphasisCommand, toggleInlineCodeCommand, wrapInHeadingCommand, turnIntoTextCommand, wrapInBulletListCommand, wrapInOrderedListCommand, wrapInBlockquoteCommand, remarkPreserveEmptyLinePlugin, sinkListItemCommand, liftListItemCommand } from '@milkdown/kit/preset/commonmark';
import { toggleStrikethroughCommand, insertTableCommand } from '@milkdown/kit/preset/gfm';
import { closeHistory, undo as proseUndo, redo as proseRedo } from '@milkdown/kit/prose/history';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory, undo, redo } from '@codemirror/commands';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { codeLanguages, codeStyle, sourceLanguages } from './languages';
import { blobDataUrl, clipboardMarkdown, diagramSvg, normalizeChatMath } from './markdown';
import type { DocumentTab, Preferences } from './shared';
import { checkNoteSize, diagramOffset, type DiagramTarget } from './drawing';
import '@milkdown/crepe/theme/common/style.css';
import '@milkdown/crepe/theme/frame.css';
import 'katex/dist/katex.min.css';

export interface EditorHandle { command(name: string, value?: string): void; insert(text: string, plain?: boolean): void; appendMarkdown(next: string, deadline: number): boolean; find(query: string, backwards?: boolean): number; replace(query: string, replacement: string, all: boolean): number; selected(): string; selectedMarkdown(): string; focus(): void }
export interface EditorHandle {
  saveDiagram(target: DiagramTarget | null, source: string): void;
}
interface Props { tab: DocumentTab; preferences: Preferences; dark: boolean; onChange(markdown: string): void; onError(message: string): void }
export const RichEditor = forwardRef<EditorHandle, Props>(function RichEditor({ tab, onChange, onError, dark }, ref) {
  const root = useRef<HTMLDivElement>(null);
  const instance = useRef<Crepe | null>(null);
  const creationRef = useRef<Promise<unknown>>(Promise.resolve());
  const run = (action: (crepe: Crepe) => void) => { const target = instance.current; if (!target) return; if (target.editor.status === EditorStatus.Created) action(target); else void creationRef.current.then(() => { if (instance.current === target) action(target); }); };
  const callbacks = useRef({ onChange, onError }); callbacks.current = { onChange, onError };
  useImperativeHandle(ref, () => ({
    command(name, value) {
      run((crepe) => crepe.editor.action((ctx) => {
        const commands: Record<string, any> = {
          bold: toggleStrongCommand, italic: toggleEmphasisCommand, strike: toggleStrikethroughCommand, inlineCode: toggleInlineCodeCommand,
          bullet: wrapInBulletListCommand, ordered: wrapInOrderedListCommand, indent: sinkListItemCommand, outdent: liftListItemCommand,
          quote: wrapInBlockquoteCommand,
        };
        if (name === 'heading') value === '0' ? callCommand(turnIntoTextCommand.key)(ctx) : callCommand(wrapInHeadingCommand.key, Number(value))(ctx);
        else if (name === 'table') callCommand(insertTableCommand.key, { row: 3, col: 3 })(ctx);
        else if (name === 'undo' || name === 'redo') { const view = ctx.get(editorViewCtx); (name === 'undo' ? proseUndo : proseRedo)(view.state, view.dispatch); }
        else if (commands[name]) callCommand(commands[name].key)(ctx);
        ctx.get(editorViewCtx).focus();
      }));
    },
    saveDiagram(target, source) {
      const crepe = instance.current;
      if (crepe?.editor.status !== EditorStatus.Created) throw new Error('The editor is still loading.');
      crepe.editor.action(ctx => {
        const view = ctx.get(editorViewCtx);
        const { tr, doc, schema, selection } = view.state;
        if (target) {
          const positions: number[] = [];
          doc.descendants((node, pos) => {
            if (node.attrs.src === target.source) positions.push(pos);
          });
          const pos = positions[target.occurrence];
          if (positions.length !== target.count || pos === undefined) throw new Error('The original diagram has changed.');
          tr.setNodeMarkup(pos, undefined, { ...doc.nodeAt(pos)!.attrs, src: source });
        } else {
          const image = schema.nodes['image-block'].create({ src: source });
          // Never delete a selection the user made while Mermaid Editor was open.
          tr.insert(selection.to, image).scrollIntoView();
        }
        const next = ctx.get(serializerCtx)(tr.doc);
        if (!next.includes(source)) throw new Error('Choose a paragraph for this diagram.');
        checkNoteSize(next);
        view.dispatch(closeHistory(tr));
        view.dispatch(closeHistory(view.state.tr));
      });
    },
    insert(text, plain = false) { run((crepe) => crepe.editor.action((ctx) => { const view = ctx.get(editorViewCtx); if (plain) view.dispatch(view.state.tr.insertText(text)); else insert(text)(ctx); view.focus(); })); },
    appendMarkdown(next, deadline) {
      const target = instance.current;
      if (target?.editor.status !== EditorStatus.Created) return false;
      return target.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const previous = view.state.doc;
        const parsed = ctx.get(parserCtx)(normalizeChatMath(next));
        if (!parsed || parsed.childCount <= previous.childCount) return false;
        for (let index = 0; index < previous.childCount; index++) {
          if (!previous.child(index).eq(parsed.child(index))) return false;
        }
        const transaction = view.state.tr.insert(previous.content.size, parsed.content.cut(previous.content.size));
        if (Date.now() >= deadline) return false;
        view.dispatch(closeHistory(transaction));
        view.dispatch(closeHistory(view.state.tr));
        return true;
      });
    },
    find: () => 0, replace: () => 0,
    selected: () => { const view = instance.current?.editor.action((ctx) => ctx.get(editorViewCtx)); return view ? view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, '\n') : ''; },
    selectedMarkdown: () => instance.current?.editor.action((ctx) => { const view = ctx.get(editorViewCtx); return view.state.selection.empty ? '' : ctx.get(serializerCtx)(view.state.doc.cut(view.state.selection.from, view.state.selection.to)); }) ?? '',
    focus: () => instance.current?.editor.action((ctx) => ctx.get(editorViewCtx).focus()),
  }), []);
  useEffect(() => {
    let active = true, ready = false;
    const host = document.createElement('div'); root.current!.append(host);
    const upload = async (file: File) => {
      try { const source = await window.desktop.insertImage(tab.id, await blobDataUrl(file)); if (!source) throw new Error('Image was not inserted.'); return source; }
      catch (error) { callbacks.current.onError(String(error)); throw error; }
    };
    const crepe = new Crepe({
      root: host, defaultValue: normalizeChatMath(tab.markdown),
      features: { [Crepe.Feature.TopBar]: false, [Crepe.Feature.AI]: false },
      featureConfigs: {
        [Crepe.Feature.Placeholder]: { text: 'Write something, paste a ChatGPT answer, or type / for options…', mode: 'doc' },
        [Crepe.Feature.ImageBlock]: { onUpload: upload, blockOnUpload: upload, inlineOnUpload: upload, proxyDomURL: (url) => /^(https?:|data:|blob:|notesimple:)/i.test(url) ? url : window.desktop.assetUrl(tab.id, url) },
        [Crepe.Feature.CodeMirror]: {
          languages: codeLanguages, theme: codeStyle,
          onCopy: (text) => { void window.desktop.clipboardWrite({ text }).catch((error) => callbacks.current.onError(String(error))); },
          renderPreview: (language, content, apply) => {
            if (language.toLowerCase() !== 'mermaid') return null;
            const element = document.createElement('div'); element.className = 'diagram'; element.textContent = 'Rendering diagram…';
            void diagramSvg(content, document.documentElement.dataset.theme === 'dark').then((svg) => { if (active) { element.innerHTML = svg; apply(element); } }).catch((error) => { element.textContent = `Diagram syntax error: ${String(error).slice(0, 250)}`; element.classList.add('render-error'); if (active) apply(element); });
            return element;
          },
        },
        [Crepe.Feature.Latex]: { katexOptions: { throwOnError: false, trust: false, strict: 'ignore' } },
      },
    });
    crepe.setReadonly(true);
    crepe.editor.config((ctx) => ctx.update(editorViewOptionsCtx, (options) => ({ ...options,
      attributes: { ...options.attributes, spellcheck: 'true' },
      handlePaste(view, event) {
        const data = event.clipboardData; if (!data) return false;
        const image = Array.from(data.files).find((file) => file.type.startsWith('image/'));
        if (image) { event.preventDefault(); void upload(image).then((url) => { if (active) crepe.editor.action(insert(`![Image](${url})`)); }).catch(() => {}); return true; }
        const text = data.getData('text/plain'), html = data.getData('text/html');
        if (text || html) { event.preventDefault(); const parsed = clipboardMarkdown(text, html); crepe.editor.action(insert(parsed)); return true; }
        return false;
      },
    })));
    // Milkdown's standard listener debounces by 200ms. Synchronize actual document
    // transactions immediately so a quick Save, tab switch or close cannot lose edits.
    crepe.editor.use($prose((ctx) => new Plugin({ view: () => ({ update(view, previous) { if (active && ready && !previous.doc.eq(view.state.doc)) callbacks.current.onChange(ctx.get(serializerCtx)(view.state.doc)); } }) })));
    instance.current = crepe;
    // Keep blank paragraphs as normal Markdown spacing instead of injecting raw
    // <br /> placeholders that would force our compatibility guard into source mode.
    const creation = crepe.editor.remove(remarkPreserveEmptyLinePlugin).then(() => crepe.create()).then(() => { if (active) { ready = true; crepe.setReadonly(false); } });
    creationRef.current = creation;
    creation.catch((error) => { if (active) callbacks.current.onError(`The rich editor could not load: ${String(error)}. Use Source mode to continue.`); });
    return () => { active = false; instance.current = null; void creation.then(() => crepe.destroy()).catch(() => {}).finally(() => host.remove()); };
  }, [tab.id, tab.revision]);
  return <div className="rich-editor document" ref={root} data-testid="rich-editor" />;
});

export const SourceEditor = forwardRef<EditorHandle, Props>(function SourceEditor({ tab, preferences, onChange, onError }, ref) {
  const root = useRef<HTMLDivElement>(null), instance = useRef<EditorView | null>(null);
  const callback = useRef(onChange); callback.current = onChange;
  const language = useRef(new Compartment());
  useImperativeHandle(ref, () => ({
    command(name, value) {
      const view = instance.current; if (!view) return;
      if (name === 'undo') { undo(view); return; } if (name === 'redo') { redo(view); return; }
      const { from, to } = view.state.selection.main, selected = view.state.sliceDoc(from, to);
      const wrappers: Record<string, [string, string]> = { bold: ['**', '**'], italic: ['*', '*'], strike: ['~~', '~~'], inlineCode: ['`', '`'], quote: ['> ', ''], bullet: ['- ', ''], ordered: ['1. ', ''] };
      const pair = name === 'heading' ? ['#'.repeat(Number(value)) + (value === '0' ? '' : ' '), ''] : wrappers[name];
      if (pair) view.dispatch({ changes: { from, to, insert: pair[0] + selected + pair[1] }, selection: { anchor: from + pair[0].length, head: from + pair[0].length + selected.length } });
      view.focus();
    },
    saveDiagram(target, source) {
      const view = instance.current;
      if (!view) throw new Error('The editor is still loading.');
      const markdown = view.state.doc.toString();
      const from = target ? diagramOffset(markdown, target) : view.state.selection.main.to;
      const to = from + (target?.source.length ?? 0);
      const insert = target ? source : '\n\n![Editable diagram](' + source + ')\n\n';
      const next = markdown.slice(0, from) + insert + markdown.slice(to);
      checkNoteSize(next);
      if (!target) diagramOffset(next, { source, occurrence: 0, count: 1 });
      view.dispatch({ changes: { from, to, insert }, annotations: isolateHistory.of('full') });
    },
    insert(text) { const view = instance.current; if (view) { view.dispatch(view.state.replaceSelection(text)); view.focus(); } },
    appendMarkdown(next, deadline) {
      const view = instance.current;
      if (!view) return false;
      const current = view.state.doc.toString();
      if (!next.startsWith(current) || Date.now() >= deadline) return false;
      view.dispatch({ changes: { from: current.length, insert: next.slice(current.length) }, annotations: isolateHistory.of('full') });
      return true;
    },
    find(query, backwards = false) {
      const view = instance.current; if (!view || !query) return -1;
      const content = view.state.doc.toString().toLocaleLowerCase(), needle = query.toLocaleLowerCase();
      const selection = view.state.selection.main;
      let index = backwards ? content.lastIndexOf(needle, Math.max(-1, selection.from - 1)) : content.indexOf(needle, selection.to);
      if (index < 0) index = backwards ? content.lastIndexOf(needle) : content.indexOf(needle);
      if (index >= 0) { view.dispatch({ selection: { anchor: index, head: index + query.length }, scrollIntoView: true }); view.focus(); }
      return index;
    },
    replace(query, replacement, all) {
      const view = instance.current; if (!view || !query) return 0;
      if (!all) { const { from, to } = view.state.selection.main; if (view.state.sliceDoc(from, to).toLocaleLowerCase() !== query.toLocaleLowerCase()) return 0; view.dispatch({ changes: { from, to, insert: replacement } }); return 1; }
      const content = view.state.doc.toString(), lower = content.toLocaleLowerCase(), needle = query.toLocaleLowerCase();
      const changes: { from: number; to: number; insert: string }[] = []; let offset = 0;
      while (offset <= lower.length) { const index = lower.indexOf(needle, offset); if (index < 0) break; changes.push({ from: index, to: index + query.length, insert: replacement }); offset = index + query.length; }
      if (changes.length) view.dispatch({ changes }); return changes.length;
    },
    selected: () => { const view = instance.current; return view ? view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to) : ''; },
    selectedMarkdown: () => { const view = instance.current; return view ? view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to) : ''; },
    focus: () => instance.current?.focus(),
  }), []);
  useEffect(() => {
    const view = new EditorView({ parent: root.current!, state: EditorState.create({ doc: tab.markdown, extensions: [lineNumbers(), drawSelection(), highlightActiveLine(), history(), keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]), EditorView.lineWrapping, codeStyle, language.current.of(markdownLanguage({ codeLanguages: sourceLanguages(preferences) })), EditorView.updateListener.of((update) => { if (update.docChanged) callback.current(update.state.doc.toString()); }), EditorView.contentAttributes.of({ 'aria-label': 'Markdown source', spellcheck: 'false' }), EditorView.domEventHandlers({ paste(event, view) {
      const data = event.clipboardData; if (!data) return false;
      const image = Array.from(data.files).find((file) => file.type.startsWith('image/'));
      if (image) { event.preventDefault(); void blobDataUrl(image).then((url) => window.desktop.insertImage(tab.id, url)).then((url) => { if (url && instance.current === view) view.dispatch(view.state.replaceSelection(`![Image](${url})`)); }).catch((error) => onError(String(error))); return true; }
      const text = data.getData('text/plain'), html = data.getData('text/html');
      if (html || text) { event.preventDefault(); view.dispatch(view.state.replaceSelection(clipboardMarkdown(text, html))); return true; }
      return false;
    } })] }) });
    instance.current = view;
    return () => { view.destroy(); instance.current = null; };
  }, [tab.id, tab.revision]);
  useEffect(() => { instance.current?.dispatch({ effects: language.current.reconfigure(markdownLanguage({ codeLanguages: sourceLanguages(preferences) })) }); }, [preferences.lispColor, preferences.pythonColor]);
  return <div className="source-editor" ref={root} data-testid="source-editor" />;
});
