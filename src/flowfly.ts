import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { visit } from 'unist-util-visit';
import { flowflyPrefix, maxNoteChars } from './shared';

export type DiagramTarget = { source: string; occurrence: number; count: number };

export function diagramTarget(root: HTMLElement, element: EventTarget | null): DiagramTarget | null {
  if (!(element instanceof HTMLImageElement)) return null;
  const source = element.getAttribute('src');
  if (!source?.startsWith(flowflyPrefix)) return null;
  const images = Array.from(root.querySelectorAll('img')).filter(img => img.getAttribute('src') === source);
  const occurrence = images.indexOf(element);
  return occurrence < 0 ? null : { source, occurrence, count: images.length };
}

// Match image destinations, never occurrences in a code sample, alt text or prose.
export function diagramOffset(markdown: string, target: DiagramTarget) {
  const tree = unified().use(remarkParse).use(remarkGfm).use(remarkMath).parse(markdown);
  const matches: number[] = [];
  visit(tree, 'image', node => {
    if (node.url !== target.source || !node.position) return;
    const { start, end } = node.position;
    const image = markdown.slice(start.offset!, end.offset!);
    const offset = image.indexOf(target.source, image.indexOf('](') + 2);
    if (offset >= 0) matches.push(start.offset! + offset);
  });
  if (matches.length !== target.count || matches[target.occurrence] === undefined)
    throw new Error('The original diagram was removed or changed. The note was left alone.');
  return matches[target.occurrence];
}

export function checkNoteSize(markdown: string) {
  if (markdown.length > maxNoteChars || new TextEncoder().encode(markdown).length > maxNoteChars)
    throw new Error('The diagram would exceed the 20 MB note limit.');
}
