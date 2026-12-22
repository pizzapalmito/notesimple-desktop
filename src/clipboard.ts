import DOMPurify from 'dompurify';
import { lightingRequirement } from './clipboardTables';

const clipboardSanitize = {
  USE_PROFILES: { html: true, svg: true, mathMl: true },
  ADD_TAGS: ['semantics', 'annotation', 'use'],
  ADD_ATTR: ['encoding'],
};

function embeddedSvg(svg: Element) {
  svg.querySelectorAll('foreignObject, image, a, animate, animateMotion, animateTransform, set').forEach((element) => element.remove());
  const ids = new Set([...svg.querySelectorAll('[id]')].map((element) => element.id));
  const isLocal = (value: string) => value.startsWith('#') && ids.has(value.slice(1));
  for (const use of svg.querySelectorAll('use')) {
    if (!isLocal(use.getAttribute('href') || use.getAttribute('xlink:href') || '')) use.remove();
  }
  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    for (const attribute of [...element.attributes]) {
      if (/href$/i.test(attribute.name)) {
        if (element.localName !== 'use' || !isLocal(attribute.value)) element.removeAttribute(attribute.name);
      } else if ([...attribute.value.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)].some((match) => !isLocal(match[2]))) {
        element.removeAttribute(attribute.name);
      }
    }
  }
  svg.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns', 'http://www.w3.org/2000/svg');
  // currentColor otherwise inherits the image document's default black.
  if (!svg.getAttribute('color')) svg.setAttribute('color', '#808080');
  const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(svg));
  return `data:image/svg+xml;base64,${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
}

function readSvgDataUrl(source: string) {
  if (source.length > 2_000_000) return null;
  const match = /^data:image\/svg\+xml(?:;charset=[\w-]+)?(;base64)?,([\s\S]*)$/i.exec(source);
  if (!match) return null;
  try {
    const payload = match[1]
      ? new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0)))
      : decodeURIComponent(match[2]);
    const fragment = DOMPurify.sanitize(payload, { ...clipboardSanitize, RETURN_DOM_FRAGMENT: true });
    return fragment?.querySelector('svg') ?? null;
  } catch {
    return null;
  }
}

// Prepare browser selections before Turndown discards layout-only elements.
// All retained illustrations are inert, self-contained SVG images.
export function prepareClipboardHtml(html: string) {
  const container = document.createElement('div');
  container.innerHTML = DOMPurify.sanitize(html, clipboardSanitize);
  container.querySelectorAll('button,script,style,nav').forEach((element) => element.remove());
  const math = new Map<string, string>();
  const prefix = `NSMATH${crypto.randomUUID().replaceAll('-', '')}`;
  const storeMath = (latex: string, display: boolean) => {
    const token = `${prefix}X${math.size}END`;
    math.set(token, display ? `\n\n$$\n${latex.trim()}\n$$\n\n` : `$${latex.trim()}$`);
    return token;
  };
  for (const element of container.querySelectorAll('.katex-display, .katex, [data-math], [data-latex], math')) {
    if (!container.contains(element) || element.closest('pre,code')) continue;
    const latex = element.getAttribute('data-math') || element.getAttribute('data-latex') || element.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    if (latex) element.replaceWith(document.createTextNode(storeMath(latex, element.matches('.katex-display, [display="block"]') || element.getAttribute('data-display') === 'true')));
  }
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);
  for (const node of textNodes) {
    if (node.parentElement?.closest('pre,code')) continue;
    // Protect the TeX before Markdown escaping can turn \[ and \times into text.
    node.textContent = node.textContent!.replace(/\\{1,2}\[([\s\S]*?)\\{1,2}\]|\\{1,2}\(([^\n]*?)\\{1,2}\)/g, (_match, block, inline) => storeMath(block ?? inline, block !== undefined));
  }
  // ChatGPT illustrations can arrive as percent-encoded SVG image sources.
  // Canonicalize them so Markdown URLs and standalone exports retain the image.
  for (const image of container.querySelectorAll<HTMLImageElement>('img[src]')) {
    const source = image.getAttribute('src')!;
    if (!/^data:image\/svg\+xml[,;]/i.test(source)) continue;
    const svg = readSvgDataUrl(source);
    if (!svg) { image.removeAttribute('src'); continue; }
    image.setAttribute('src', embeddedSvg(svg));
    if (!image.alt) image.alt = svg.getAttribute('aria-label') || svg.querySelector('title')?.textContent || 'Diagram';
  }
  for (const svg of container.querySelectorAll('svg')) {
    if (!container.contains(svg)) continue;
    if (svg.closest('pre,code')) { svg.remove(); continue; }
    // A selection may include toolbar glyphs; don't turn them into note images.
    const width = Number(svg.getAttribute('width')), height = Number(svg.getAttribute('height'));
    if (width > 0 && height > 0 && width <= 24 && height <= 24 && !svg.querySelector('text')) { svg.remove(); continue; }
    const image = document.createElement('img');
    image.alt = svg.getAttribute('aria-label') || svg.querySelector('title')?.textContent || 'Diagram';
    image.src = embeddedSvg(svg);
    svg.replaceWith(image);
  }
  // ChatGPT cards often use flex/grid rows instead of semantic table elements.
  // Require repeated, equally sized rows and an explicit layout/table signal.
  for (const group of [...container.querySelectorAll('div,section,[role="table"],[role="grid"]')].reverse()) {
    if (!container.contains(group) || group.closest('table,pre,code')) continue;
    const rows = [...group.children].filter((child) => child.textContent?.trim() || child.querySelector('img,svg,pre'));
    if (rows.length < 2 || [...group.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) continue;
    if (rows.some((row) => !row.matches('div,[role="row"]') || row.querySelector('table,pre,ul,ol,img,svg,h1,h2,h3,h4,h5,h6'))) continue;
    const cells = rows.map((row) => [...row.children]);
    const count = cells[0].length;
    if (count < 2 || count > 12 || cells.some((row) => row.length !== count || row.some((cell) => !cell.textContent?.trim() || cell.querySelector('div,section')))) continue;
    const layout = (element: Element) => element.matches('[role="table"],[role="grid"],[role="row"],[data-d-direction]') || /(?:\b(?:inline-)?(?:flex|grid)\b|display\s*:\s*(?:flex|grid))/.test(`${element.className} ${element.getAttribute('style') || ''}`);
    const lightingCard = count === 3 && cells.length >= 3 && cells.every(([letter, , status], index) =>
      /^[A-Z]$/.test(letter.textContent!.trim()) &&
      letter.textContent!.trim().charCodeAt(0) === cells[0][0].textContent!.trim().charCodeAt(0) + index &&
      lightingRequirement.test(status.textContent!.trim())
    );
    if (!lightingCard && !layout(group) && !rows.every(layout)) continue;
    const table = document.createElement('table');
    if (lightingCard) {
      const row = table.createTHead().insertRow();
      for (const text of ['Column', 'Control', 'Requirement']) {
        const cell = document.createElement('th');
        cell.textContent = text;
        row.append(cell);
      }
    }
    const body = table.createTBody();
    for (const row of cells) { const tr = body.insertRow(); for (const cell of row) tr.insertCell().append(...cell.childNodes); }
    group.replaceWith(table);
  }
  const structured = math.size > 0 || !!container.querySelector('table,img,pre,ul,ol,blockquote,strong,em,h1,h2,h3,h4,h5,h6');
  return { container, math, structured };
}
