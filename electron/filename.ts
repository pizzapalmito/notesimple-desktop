import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';

function visibleText(node: any): string {
  if (['text', 'inlineCode', 'code'].includes(node.type)) return node.value ?? '';
  if (node.type === 'image') return node.alt ?? '';
  if (node.type === 'break') return ' ';
  if (!Array.isArray(node.children)) return '';
  const separator = ['root', 'list', 'listItem', 'blockquote', 'table', 'tableRow'].includes(node.type) ? ' ' : '';
  return node.children.map(visibleText).join(separator);
}

/** Suggest a name only; the save dialog remains editable and owns the final path. */
export function suggestFilename(markdown: string, currentTitle = 'Untitled.md'): string {
  const extension = /\.(txt|markdown)$/i.exec(currentTitle)?.[0].toLowerCase() ?? '.md';
  const source = markdown.replace(/^\uFEFF/, '').replace(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)\s*(?:\r?\n|$)/, '');
  const tree = unified().use(remarkParse).use(remarkGfm).parse(source);
  const heading = tree.children.find((node) => node.type === 'heading' && visibleText(node).trim());
  let candidate = heading ? visibleText(heading) : visibleText(tree).trim().split(/\s+/u).slice(0, 3).join(' ');
  candidate = candidate.replace(/\.(md|markdown|txt)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/gu, ' ').trim();
  candidate = Array.from(candidate).slice(0, 80).join('').replace(/[. ]+$/g, '') || 'Untitled';
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(candidate)) candidate = `Note ${candidate}`;
  return candidate + extension;
}
