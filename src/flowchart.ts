export const shapeNames = { terminal: 'Start / end', process: 'Process', decision: 'Decision' } as const;
const delimiters = { terminal: ['([', '])'], process: ['[', ']'], decision: ['{', '}'] } as const;

export type Shape = keyof typeof shapeNames;
export type Direction = 'TD' | 'LR';
export type Point = { x: number; y: number };
export type FlowNode = Point & { id: number; shape: Shape; label: string };
export type FlowArrow = { from: number; to: number; label: string };
export type Flowchart = { nodes: FlowNode[]; arrows: FlowArrow[]; direction: Direction; nextId: number };

export const labelLimit = 120;
export const nodeLabel = (node: FlowNode) => node.label.trim() || shapeNames[node.shape];
export const arrowKey = (arrow: FlowArrow) => `${arrow.from}-${arrow.to}`;
export const emptyFlowchart = (): Flowchart => ({ nodes: [], arrows: [], direction: 'TD', nextId: 1 });

export function exampleFlowchart(): Flowchart {
  return {
    direction: 'TD', nextId: 6,
    nodes: [
      { id: 1, shape: 'terminal', label: 'Start', x: 0, y: -184 },
      { id: 2, shape: 'process', label: 'Review request', x: 0, y: -92 },
      { id: 3, shape: 'decision', label: 'Ready to share?', x: 0, y: 20 },
      { id: 4, shape: 'terminal', label: 'Request edits', x: -158, y: 148 },
      { id: 5, shape: 'terminal', label: 'Publish', x: 158, y: 148 },
    ],
    arrows: [
      { from: 1, to: 2, label: '' }, { from: 2, to: 3, label: '' },
      { from: 3, to: 4, label: 'No' }, { from: 3, to: 5, label: 'Yes' },
    ],
  };
}

export function addArrow(chart: Flowchart, from: number, to: number): Flowchart {
  if (from === to || !chart.nodes.some((node) => node.id === from) || !chart.nodes.some((node) => node.id === to)
    || chart.arrows.some((arrow) => arrow.from === from && arrow.to === to)) return chart;
  return { ...chart, arrows: [...chart.arrows, { from, to, label: '' }] };
}

export function removeNode(chart: Flowchart, id: number): Flowchart {
  return {
    ...chart,
    nodes: chart.nodes.filter((node) => node.id !== id),
    arrows: chart.arrows.filter((arrow) => arrow.from !== id && arrow.to !== id),
  };
}

function escapeLabel(label: string) {
  return label.replace(/["#&<>`%\\|;\p{Cc}]/gu, (character) => {
    if (character === '"') return '#quot;';
    if (/\p{Cc}/u.test(character)) return ' ';
    return `#${character.codePointAt(0)};`;
  });
}

export function flowchartSource({ direction, nodes, arrows }: Flowchart) {
  const declarations = nodes.map((node) => {
    const [left, right] = delimiters[node.shape];
    return `    n${node.id}${left}"${escapeLabel(nodeLabel(node))}"${right}`;
  });
  const connections = arrows.map(({ from, to, label }) => {
    const text = label.trim();
    return `    n${from}${text ? ` -- "${escapeLabel(text)}"` : ''} --> n${to}`;
  });
  return [`flowchart ${direction}`, ...declarations, ...connections, ''].join('\n');
}
