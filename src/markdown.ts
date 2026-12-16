import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeSlug from 'rehype-slug';
import { common } from 'lowlight';
import lispLanguage from 'highlight.js/lib/languages/lisp';
import { visit } from 'unist-util-visit';
import DOMPurify from 'dompurify';
import mermaid from 'mermaid';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { prepareClipboardHtml } from './clipboard';
import { formatClipboardTable, restoreSelectionTables } from './clipboardTables';
import { isLisp, isPython } from './languages';
import { maxDiagramChars, type Preferences } from './shared';
import documentCss from './document.css?inline';
import katexCss from 'katex/dist/katex.min.css?inline';

export function normalizeChatMath(markdown: string): string {
  const tree = unified().use(remarkParse).parse(markdown);
  const protectedRanges: [number, number][] = [];
  visit(tree, (node: any) => {
    if (['code', 'inlineCode', 'html'].includes(node.type) && node.position) protectedRanges.push([node.position.start.offset, node.position.end.offset]);
  });
  protectedRanges.sort((a, b) => a[0] - b[0]);
  const transform = (text: string) => text.replace(/\\{1,2}\[([\s\S]*?)\\{1,2}\]/g, (_whole, value) => `\n$$\n${value.trim()}\n$$\n`).replace(/\\{1,2}\(([^\n]*?)\\{1,2}\)/g, (_whole, value) => `$${value}$`);
  let output = '', offset = 0;
  for (const [start, end] of protectedRanges) { if (start < offset) continue; output += transform(markdown.slice(offset, start)) + markdown.slice(start, end); offset = end; }
  return output + transform(markdown.slice(offset));
}
export function unsupportedReason(markdown: string): string | null {
  if (/^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)\s*(?:\r?\n|$)/.test(markdown)) return 'This document contains front matter.';
  const tree = unified().use(remarkParse).use(remarkGfm).use(remarkMath).parse(markdown);
  let reason: string | null = null;
  visit(tree, (node: any) => {
    if (node.type === 'html') reason = 'This document contains raw HTML.';
    if (/^footnote/.test(node.type)) reason = 'This document contains footnotes.';
    if (node.type === 'text' && /\[\[[^\]]+\]\]|^:::/m.test(node.value)) reason = 'This document contains extended Markdown syntax.';
  });
  return reason;
}
const enhancedLisp: typeof lispLanguage = (hljs) => {
  const grammar = lispLanguage(hljs);
  const keywords = grammar.keywords as Record<string, string> | undefined;
  if (keywords && typeof keywords === 'object') keywords.built_in = `${keywords.built_in ?? ''} ssget sslength princ prompt entget entmod entmake entsel command setvar getvar vl-load-com vlax-get-acad-object vla-get-activedocument vlax-ename->vla-object vlax-get-property vla-put-color vl-catch-all-apply`;
  grammar.aliases = ['autolisp', 'auto-lisp', 'common-lisp', 'cl', 'commonlisp'];
  return grammar;
};
let diagramCounter = 0;
let diagramQueue = Promise.resolve();
export async function diagramSvg(source: string, dark = false): Promise<string> {
  let output = '';
  let failure: unknown;
  const job = diagramQueue.catch(() => {}).then(async () => {
    try {
      if (source.length > maxDiagramChars) throw new Error('Diagram exceeds 100,000 characters.');
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', htmlLabels: false, flowchart: { htmlLabels: false }, theme: 'base', themeVariables: { darkMode: dark, background: dark ? '#232323' : '#F9F9F9', primaryColor: dark ? '#303030' : '#E7E5E5', secondaryColor: dark ? '#303030' : '#F9F9F9', tertiaryColor: dark ? '#232323' : '#E7E5E5', primaryTextColor: dark ? '#F9F9F9' : '#232323', secondaryTextColor: dark ? '#F9F9F9' : '#232323', tertiaryTextColor: dark ? '#F9F9F9' : '#232323', primaryBorderColor: '#0067FF', secondaryBorderColor: '#6E7174', tertiaryBorderColor: '#6E7174', lineColor: dark ? '#E7E5E5' : '#6E7174', textColor: dark ? '#F9F9F9' : '#232323', edgeLabelBackground: dark ? '#232323' : '#F9F9F9' }, fontFamily: 'Segoe UI, Arial, sans-serif', suppressErrorRendering: true });
      output = (await mermaid.render(`ns-diagram-${++diagramCounter}`, source)).svg;
    } catch (error) { failure = error; }
  });
  diagramQueue = job;
  await job;
  if (failure) throw failure;
  return DOMPurify.sanitize(output, { USE_PROFILES: { html: true, svg: true, svgFilters: true }, ADD_TAGS: ['foreignObject'], ADD_ATTR: ['xmlns'] });
}
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
function normalizeLanguageClasses() {
  return (tree: any) => visit(tree, 'element', (node: any) => {
    if (node.tagName === 'code' && Array.isArray(node.properties?.className)) node.properties.className = node.properties.className.map((name: string) => name.startsWith('language-') ? name.toLowerCase() : name);
  });
}
export async function renderMarkdown(markdown: string, preferences: Preferences, dark: boolean, documentId?: string): Promise<string> {
  const noColor = [...(!preferences.lispColor ? ['lisp', 'autolisp', 'auto-lisp', 'common-lisp', 'cl', 'commonlisp'] : []), ...(!preferences.pythonColor ? ['python', 'py'] : []), 'mermaid'];
  const result = await unified().use(remarkParse).use(remarkGfm).use(remarkMath)
    .use(remarkRehype).use(rehypeKatex, { strict: 'ignore', trust: false }).use(rehypeSlug).use(normalizeLanguageClasses)
    .use(rehypeHighlight, { languages: { ...common, lisp: enhancedLisp }, plainText: noColor, detect: false })
    .use(rehypeStringify).process(normalizeChatMath(markdown));
  const container = document.createElement('div');
  container.innerHTML = DOMPurify.sanitize(String(result), { USE_PROFILES: { html: true, svg: true, mathMl: true }, ADD_ATTR: ['class', 'style'] });
  for (const pre of container.querySelectorAll('pre')) {
    const code = pre.querySelector('code'); if (!code) continue;
    const name = [...code.classList].find((name) => name.startsWith('language-'))?.slice(9) ?? 'text';
    if (name === 'mermaid') {
      const figure = document.createElement('figure'); figure.className = 'diagram';
      try { figure.innerHTML = await diagramSvg(code.textContent ?? '', dark); }
      catch (error) { figure.innerHTML = `<div class="render-error">Diagram syntax error</div><pre>${escapeHtml(code.textContent ?? '')}</pre><small>${escapeHtml(String(error).slice(0, 300))}</small>`; }
      pre.replaceWith(figure);
    } else {
      const card = document.createElement('div'); card.className = 'code-card'; card.dataset.language = name;
      const label = isLisp(name) ? 'AutoLISP / LISP' : isPython(name) ? 'Python' : name;
      const header = document.createElement('div'); header.className = 'code-header';
      const language = document.createElement('span'); language.textContent = label;
      const button = document.createElement('button'); button.className = 'copy-code'; button.textContent = 'Copy'; button.setAttribute('aria-label', `Copy ${label} code`);
      header.append(language, button); pre.replaceWith(card); card.append(header, pre);
    }
  }
  for (const image of container.querySelectorAll('img')) {
    const source = image.getAttribute('src') ?? '';
    image.dataset.originalSrc = source;
    if (documentId && !/^(?:https?:|data:|blob:|notesimple:)/i.test(source)) image.src = window.desktop.assetUrl(documentId, source);
    image.loading = 'eager';
  }
  return container.innerHTML;
}
export async function makeStandalone(html: string, title: string, documentId: string, dark: boolean): Promise<{ html: string; missing: string[] }> {
  const container = document.createElement('div'); container.innerHTML = html;
  container.querySelectorAll('.copy-code').forEach((button) => button.remove());
  const missing: string[] = [];
  for (const image of container.querySelectorAll('img')) {
    const source = image.dataset.originalSrc ?? image.getAttribute('src') ?? '';
    let embedded: string | null = null;
    if (/^https:\/\//i.test(source)) {
      try {
        const response = await fetch(source, { signal: AbortSignal.timeout(8000), credentials: 'omit' });
        if (response.ok && /^image\//.test(response.headers.get('content-type') ?? '')) {
          const blob = await response.blob();
          if (blob.size <= 25_000_000) embedded = await blobDataUrl(blob);
        }
      } catch { /* Report unembeddable images to the user. */ }
    } else embedded = await window.desktop.embedImage(documentId, source);
    if (embedded) image.src = embedded;
    else { missing.push(source); const placeholder = document.createElement('span'); placeholder.className = 'missing-image'; placeholder.textContent = `[Image unavailable: ${image.alt || source}]`; image.replaceWith(placeholder); }
    image.removeAttribute('data-original-src');
  }
  return { html: `<!doctype html><html lang="en" data-theme="${dark ? 'dark' : 'light'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'none'"><title>${escapeHtml(title)}</title><style>${katexCss}\n${documentCss}</style></head><body><article class="document">${container.innerHTML}</article></body></html>`, missing };
}
export function blobDataUrl(blob: Blob): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); }); }
const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', strongDelimiter: '**' });
turndown.use(gfm);
turndown.addRule('math', {
  filter: (node) => node instanceof HTMLElement && (node.hasAttribute('data-math') || node.classList.contains('katex')),
  replacement: (_content, node) => { const element = node as HTMLElement; const latex = element.getAttribute('data-math') || element.querySelector('annotation[encoding="application/x-tex"]')?.textContent; if (!latex) return element.textContent ?? ''; return element.parentElement?.classList.contains('katex-display') ? `\n\n$$\n${latex}\n$$\n\n` : `$${latex}$`; },
});
turndown.addRule('languageCode', {
  filter: (node) => node.nodeName === 'PRE',
  replacement: (_content, node) => { const element = node as HTMLElement; const code = element.querySelector('code'); const lang = code?.className.match(/language-([\w+-]+)/)?.[1] ?? element.getAttribute('data-language') ?? ''; const content = code?.textContent ?? element.textContent ?? ''; const longest = Math.max(2, ...Array.from(content.matchAll(/`+/g), (match) => match[0].length)); const fence = '`'.repeat(longest + 1); return `\n\n${fence}${lang}\n${content.replace(/\n$/, '')}\n${fence}\n\n`; },
});
turndown.addRule('clipboardTable', {
  filter: 'table',
  replacement: (_content, node) => {
    const table = node as HTMLTableElement;
    const rows = [...table.rows];
    if (!rows.length) return '';
    const count = Math.max(...rows.map((row) => row.cells.length));
    const values = rows.map((row) => Array.from({ length: count }, (_, index) => {
      const cell = row.cells[index];
      return cell ? turndown.turndown(cell.innerHTML).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim() : '';
    }));
    const hasHeader = [...rows[0].cells].every((cell) => cell.tagName === 'TH') || rows[0].parentElement?.tagName === 'THEAD';
    const header = hasHeader ? values.shift()! : Array(count).fill('');
    return `\n\n${formatClipboardTable(values, header)}\n\n`;
  },
});
export function htmlToMarkdown(html: string): string {
  return convertClipboardHtml(prepareClipboardHtml(html));
}
function convertClipboardHtml({ container, math }: ReturnType<typeof prepareClipboardHtml>) {
  let markdown = turndown.turndown(container.innerHTML);
  for (const [token, latex] of math) markdown = markdown.replaceAll(token, () => latex);
  return normalizeChatMath(markdown);
}
export function clipboardMarkdown(text: string, html: string) {
  // ChatGPT's copy button supplies Markdown; browser selections often supply semantic HTML.
  const looksMarkdown = /(?:^|\n)(?:#{1,6}\s|```|~~~|\s*[-*+]\s|\s*\d+\.\s|\s*>\s)|\*\*[^*]+\*\*|\[[^\]]+\]\([^\)]+\)|\$\$|\\\[/.test(text);
  // Numbered headings and bullets in a browser selection also look like Markdown.
  // Prefer its HTML when it carries tables, math or illustrations absent from text.
  const prepared = html ? prepareClipboardHtml(html) : null;
  const markdown = prepared && (!text || !looksMarkdown || prepared.structured)
    ? convertClipboardHtml(prepared)
    : normalizeChatMath(text);
  return restoreSelectionTables(markdown);
}
