import { useEffect, useRef, type PointerEvent } from 'react';
import { Icon } from './Icon';
import { arrowKey, exampleFlowchart, nodeLabel, type FlowArrow, type FlowNode, type Flowchart, type Point } from './flowchart';

export type Camera = Point & { scale: number };
export const defaultCamera: Camera = { x: 0, y: 0, scale: 1 };

const sizes = { terminal: [136, 52], process: [136, 55], decision: [152, 98] } as const;
const zoomRange = (scale: number) => Math.min(2, Math.max(.25, scale));

function port(node: FlowNode, towards: Point): Point {
  const [width, height] = sizes[node.shape];
  const x = (towards.x - node.x) / (width / 2), y = (towards.y - node.y) / (height / 2);
  const distance = node.shape === 'decision' ? Math.abs(x) + Math.abs(y) : Math.max(Math.abs(x), Math.abs(y));
  return distance ? { x: node.x + x * width / 2 / distance, y: node.y + y * height / 2 / distance } : node;
}

function wire(from: FlowNode, to: FlowNode, reciprocal: boolean) {
  const x = to.x - from.x, y = to.y - from.y;
  const offset = reciprocal ? 34 / (Math.hypot(x, y) || 1) : 0;
  const middle = { x: (from.x + to.x) / 2 - y * offset, y: (from.y + to.y) / 2 + x * offset };
  const start = port(from, middle), end = port(to, middle);
  return {
    path: `M ${start.x} ${start.y} Q ${middle.x} ${middle.y} ${end.x} ${end.y}`,
    labelX: (start.x + middle.x * 2 + end.x) / 4,
    labelY: (start.y + middle.y * 2 + end.y) / 4 - 7,
  };
}

type Drag = { pointer: number; screen: Point; origin: Point; node: number | null; moved: boolean };
interface CanvasProps {
  chart: Flowchart;
  camera: Camera;
  setCamera: (camera: Camera) => void;
  selectedNode?: number;
  selectedArrow?: string;
  connecting: boolean;
  connectionStart: number | null;
  selectNode: (node: FlowNode) => void;
  selectArrow: (arrow: FlowArrow) => void;
  clearSelection: () => void;
  moveNode: (id: number, point: Point) => void;
  loadExample: (chart: Flowchart) => void;
}

export function FlowchartCanvas({
  chart, camera, setCamera, selectedNode, selectedArrow, connecting, connectionStart,
  selectNode, selectArrow, clearSelection, moveNode, loadExample,
}: CanvasProps) {
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const nodes = new Map(chart.nodes.map((node) => [node.id, node]));
  const arrows = new Set(chart.arrows.map(arrowKey));

  function zoom(next: number, center: Point = { x: 0, y: 0 }) {
    const scale = zoomRange(next), ratio = scale / camera.scale;
    setCamera({ x: center.x + (camera.x - center.x) * ratio, y: center.y + (camera.y - center.y) * ratio, scale });
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      zoom(camera.scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12), {
        x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2,
      });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [camera, setCamera]);

  function fit(items: FlowNode[]) {
    const area = canvas.current;
    if (!area || !items.length) { setCamera(defaultCamera); return; }
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const node of items) {
      const [width, height] = sizes[node.shape];
      left = Math.min(left, node.x - width / 2);
      right = Math.max(right, node.x + width / 2);
      top = Math.min(top, node.y - height / 2);
      bottom = Math.max(bottom, node.y + height / 2);
    }
    const scale = zoomRange(Math.min(1, (area.clientWidth - 44) / (right - left), (area.clientHeight - 64) / (bottom - top)));
    setCamera({ x: -(left + right) / 2 * scale, y: -(top + bottom) / 2 * scale, scale });
  }

  function startDrag(event: PointerEvent<HTMLElement>, node: FlowNode | null) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    drag.current = {
      pointer: event.pointerId, screen: { x: event.clientX, y: event.clientY }, origin: node ?? camera,
      node: node?.id ?? null, moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function trackDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const x = event.clientX - current.screen.x, y = event.clientY - current.screen.y;
    if (!current.moved && Math.hypot(x, y) < 3) return;
    current.moved = true;
    if (current.node === null) setCamera({ x: current.origin.x + x, y: current.origin.y + y, scale: camera.scale });
    else moveNode(current.node, { x: Math.round(current.origin.x + x / camera.scale), y: Math.round(current.origin.y + y / camera.scale) });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    drag.current = null;
    if (event.type === 'pointerup' && current.node === null && !current.moved && !connecting) clearSelection();
  }

  function showExample() {
    const example = exampleFlowchart();
    loadExample(example);
    fit(example.nodes);
  }

  return <div className={`flowchart-canvas${connecting ? ' connecting' : ''}`} ref={canvas} role="group"
    aria-label="Flowchart canvas" onPointerDown={(event) => startDrag(event, null)} onPointerMove={trackDrag}
    onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
    style={{ backgroundPosition: `calc(50% + ${camera.x}px) calc(50% + ${camera.y}px)`, backgroundSize: `${18 * camera.scale}px ${18 * camera.scale}px` }}>
    <div className="flowchart-plane" style={{ left: `calc(50% + ${camera.x}px)`, top: `calc(50% + ${camera.y}px)`, transform: `scale(${camera.scale})` }}>
      <svg className="flowchart-wires" width="1" height="1" aria-hidden="true">
        <defs><marker id="flowchart-arrowhead" viewBox="0 0 10 10" markerWidth="6" markerHeight="6" refX="9" refY="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 Z" fill="context-stroke" />
        </marker></defs>
        {chart.arrows.map((arrow) => {
          const from = nodes.get(arrow.from), to = nodes.get(arrow.to);
          if (!from || !to) return null;
          const key = arrowKey(arrow), route = wire(from, to, arrows.has(`${arrow.to}-${arrow.from}`));
          return <g key={key} className={selectedArrow === key ? 'selected' : undefined} onPointerDown={(event) => event.stopPropagation()} onClick={() => selectArrow(arrow)}>
            <path className="flowchart-wire" d={route.path} markerEnd="url(#flowchart-arrowhead)" />
            <path className="flowchart-wire-hit" d={route.path} />
            {arrow.label.trim() && <text x={route.labelX} y={route.labelY} textAnchor="middle">{arrow.label.trim()}</text>}
          </g>;
        })}
      </svg>
      {chart.nodes.map((node) => {
        const [width, height] = sizes[node.shape];
        const label = nodeLabel(node);
        return <button key={node.id} type="button" className={`flowchart-node ${node.shape}${connectionStart === node.id ? ' origin' : ''}`}
          aria-pressed={selectedNode === node.id || connectionStart === node.id} title={label}
          style={{ width, height, left: node.x - width / 2, top: node.y - height / 2 }}
          onPointerDown={(event) => { event.stopPropagation(); if (!connecting) startDrag(event, node); }}
          onClick={() => selectNode(node)}><span>{label}</span></button>;
      })}
    </div>
    {!chart.nodes.length && <div className="flowchart-empty" onPointerDown={(event) => event.stopPropagation()}>
      <Icon name="diagram" size={30} />
      <strong>Start with a shape</strong>
      <button type="button" onClick={showExample}>Load example</button>
    </div>}
    <div className="flowchart-zoom" aria-label="Canvas zoom" role="group" onPointerDown={(event) => event.stopPropagation()}>
      <button type="button" aria-label="Zoom out" onClick={() => zoom(camera.scale / 1.2)} disabled={camera.scale <= .25}>−</button>
      <output>{Math.round(camera.scale * 100)}%</output>
      <button type="button" aria-label="Zoom in" onClick={() => zoom(camera.scale * 1.2)} disabled={camera.scale >= 2}>+</button>
      <button type="button" onClick={() => fit(chart.nodes)}>Fit</button>
    </div>
  </div>;
}
