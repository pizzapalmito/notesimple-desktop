import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import { visit } from 'unist-util-visit';

export function formatClipboardTable(rows: string[][], header: string[]) {
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [
    line(header),
    line(header.map(() => '---')),
    ...rows.map(line),
  ].join('\n');
}

function escapeCell(text: string) {
  return text.trim().replace(/[\\`*_{}\[\]<>|&~$]/g, '\\$&');
}

function tabCells(line: string) {
  const cells = line.split('\t');
  if (cells.length < 2 || cells.length > 32 || !cells[0].trim()) return null;
  return cells;
}

export const lightingRequirement = /^(?:REQ|ADD\d+|[–—-])$/;
const cellText = (line: string) => line.trim().replace(/^(\*\*|__)(.*)\1$/, '$2').trim();

// The lighting-control card can be exported as three fields on separate lines.
// A run of at least three consecutive letter labels and requirement codes
// distinguishes these rows from ordinary prose, lists and short fragments.
function lightingRows(lines: string[], start: number) {
  const rows: string[][] = [];
  let cursor = start;
  let nextLetter = cellText(lines[start]).charCodeAt(0);
  const skipBlanks = (from: number) => {
    while (from < lines.length && !lines[from].trim()) from++;
    return from;
  };
  while (cursor < lines.length && cellText(lines[cursor]) === String.fromCharCode(nextLetter) && nextLetter <= 90) {
    const description = skipBlanks(cursor + 1);
    const status = skipBlanks(description + 1);
    if (!lines[description] || !lines[status]) break;
    const label = lines[description].trim();
    const code = cellText(lines[status]);
    if (!label || label.length > 120 || !lightingRequirement.test(code)) break;
    rows.push([String.fromCharCode(nextLetter), label, code].map(escapeCell));
    cursor = skipBlanks(status + 1);
    nextLetter++;
  }
  return rows.length >= 3 && rows.some((row) => /^(?:REQ|ADD\d+)$/.test(row[2]))
    ? { rows, end: cursor }
    : null;
}

export function restoreSelectionTables(markdown: string) {
  if (!markdown.includes('\t') && !/(?:^|\n)\s*(?:\*\*|__)?(?:REQ|ADD\d+)(?:\*\*|__)?\s*(?:\n|$)/.test(markdown)) return markdown;
  const lines = markdown.split(/\r?\n/);
  const protectedLines = new Set<number>();
  visit(unified().use(remarkParse).use(remarkMath).parse(markdown), (node) => {
    if (node.type !== 'code' && node.type !== 'html' && node.type !== 'math') return;
    if (!node.position) return;
    for (let row = node.position.start.line - 1; row < node.position.end.line; row++) protectedLines.add(row);
  });
  const result: string[] = [];
  for (let index = 0; index < lines.length;) {
    if (!protectedLines.has(index)) {
      const header = tabCells(lines[index]);
      if (header) {
        const rows: string[][] = [];
        let end = index + 1;
        while (end < lines.length && !protectedLines.has(end)) {
          const cells = tabCells(lines[end]);
          if (cells?.length !== header.length) break;
          rows.push(cells.map(escapeCell));
          end++;
        }
        if (rows.length && header.every((cell) => cell.trim())) {
          result.push('', formatClipboardTable(rows, header.map(escapeCell)), '');
          index = end;
          continue;
        }
      }
      if (/^[A-Z]$/.test(cellText(lines[index]))) {
        const table = lightingRows(lines, index);
        if (table && !lines.slice(index, table.end).some((_, offset) => protectedLines.has(index + offset))) {
          result.push('', formatClipboardTable(table.rows, ['Column', 'Control', 'Requirement']), '');
          index = table.end;
          continue;
        }
      }
    }
    result.push(lines[index++]);
  }
  return result.join('\n');
}
