import { useEffect, useRef, useState, type RefObject } from 'react';
import { FlowchartCanvas, defaultCamera } from './FlowchartCanvas';
import { Icon } from './Icon';
import {
  addArrow, arrowKey, emptyFlowchart, flowchartSource, labelLimit, nodeLabel, removeNode, shapeNames,
  type Direction, type FlowArrow, type FlowNode, type Point, type Shape,
} from './flowchart';
import { maxDiagramChars } from './shared';
import './flowchart.css';

type Selection = { node: number } | { arrow: string } | null;
const shapes = Object.keys(shapeNames) as Shape[];
const moves = [
  { label: 'Move left', symbol: '←', x: -24, y: 0 }, { label: 'Move up', symbol: '↑', x: 0, y: -24 },
  { label: 'Move down', symbol: '↓', x: 0, y: 24 }, { label: 'Move right', symbol: '→', x: 24, y: 0 },
];

interface Props {
  open: boolean;
  canInsert: boolean;
  exportButton: RefObject<HTMLButtonElement | null>;
  onDismiss: (inserted: boolean) => void;
  onInsert: (source: string) => string | null;
}

export function FlowchartTool({ open, canInsert, exportButton, onDismiss, onInsert }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const connectButton = useRef<HTMLButtonElement>(null);
  const confirmCancel = useRef<HTMLButtonElement>(null);
  const [chart, setChart] = useState(emptyFlowchart);
  const [camera, setCamera] = useState(defaultCamera);
  const [selection, setSelection] = useState<Selection>(null);
  const [connecting, setConnecting] = useState(false);
  const [firstNode, setFirstNode] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const source = flowchartSource(chart);
  const node = selection && 'node' in selection ? chart.nodes.find(({ id }) => id === selection.node) : undefined;
  const arrow = selection && 'arrow' in selection ? chart.arrows.find((item) => arrowKey(item) === selection.arrow) : undefined;
  const tooLarge = source.length > maxDiagramChars;
  const canOutput = chart.nodes.length > 0 && !tooLarge;

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
  }, [open]);
  useEffect(() => { if (confirmReset) confirmCancel.current?.focus(); }, [confirmReset]);

  function stopConnecting() { setConnecting(false); setFirstNode(null); }
  function dismiss(inserted = false) {
    dialog.current?.close();
    stopConnecting();
    setConfirmReset(false);
    setMessage('');
    setError('');
    onDismiss(inserted);
  }

  function addShape(shape: Shape) {
    const center = { x: Math.round(-camera.x / camera.scale), y: Math.round(-camera.y / camera.scale) };
    const point = { ...center };
    while (chart.nodes.some((item) => Math.abs(item.x - point.x) < 156 && Math.abs(item.y - point.y) < 108)) {
      point.x += 168;
      if (point.x > center.x + 168) { point.x = center.x - 168; point.y += 112; }
    }
    const id = chart.nextId;
    setChart({ ...chart, nextId: id + 1, nodes: [...chart.nodes, { ...point, id, shape, label: '' }] });
    setSelection({ node: id });
    setCamera({ ...camera, x: -point.x * camera.scale, y: -point.y * camera.scale });
    stopConnecting();
    setMessage('');
  }

  function selectNode(next: FlowNode) {
    setSelection({ node: next.id });
    setMessage('');
    if (!connecting) return;
    if (firstNode === null) setFirstNode(next.id);
    else if (firstNode === next.id) setMessage('Choose a different node for the end of the arrow.');
    else {
      setChart((current) => addArrow(current, firstNode, next.id));
      setSelection({ arrow: arrowKey({ from: firstNode, to: next.id, label: '' }) });
      stopConnecting();
    }
  }

  function selectArrow(next: FlowArrow) {
    setSelection({ arrow: arrowKey(next) });
    stopConnecting();
    setMessage('');
  }

  function updateNode(id: number, patch: Partial<Pick<FlowNode, 'x' | 'y' | 'shape' | 'label'>>) {
    setChart((current) => ({ ...current, nodes: current.nodes.map((item) => item.id === id ? { ...item, ...patch } : item) }));
  }

  function removeSelection() {
    if (node) setChart((current) => removeNode(current, node.id));
    if (arrow) setChart((current) => ({ ...current, arrows: current.arrows.filter((item) => item.from !== arrow.from || item.to !== arrow.to) }));
    setSelection(null);
    stopConnecting();
  }

  function reset() {
    setChart(emptyFlowchart());
    setCamera(defaultCamera);
    setSelection(null);
    setConfirmReset(false);
    setMessage('');
    setError('');
    stopConnecting();
  }

  function arrowLabel(item: FlowArrow) {
    const from = chart.nodes.find(({ id }) => id === item.from);
    const to = chart.nodes.find(({ id }) => id === item.to);
    return from && to ? `${nodeLabel(from)} → ${nodeLabel(to)}` : 'Arrow';
  }

  async function copy() {
    setError('');
    try { await window.desktop.clipboardWrite({ text: source }); setMessage('Mermaid source copied.'); }
    catch (failure) { setError(`Could not copy the Mermaid source. ${String(failure)}`); }
  }

  async function exportSource() {
    if (!canOutput || exporting) return;
    setExporting(true);
    setError('');
    try {
      const result = await window.desktop.exportFile('mmd', 'Flowchart', source);
      if (result.path) setMessage('Mermaid file saved.');
    } catch (failure) { setError(`Could not export the Mermaid source. ${String(failure)}`); }
    finally { setExporting(false); }
  }

  const guidance = connecting ? (firstNode === null ? 'Select the start node.' : 'Select the end node.') :
    canInsert ? 'Mermaid arranges the inserted diagram using the export layout.' : 'Open an editable note to insert the flowchart.';

  return <dialog ref={dialog} className="flowchart-dialog" aria-labelledby="flowchart-title"
    onCancel={(event) => {
      event.preventDefault();
      if (confirmReset) setConfirmReset(false);
      else if (connecting) { stopConnecting(); setMessage(''); connectButton.current?.focus(); }
      else dismiss();
    }}
    onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void exportSource();
      }
    }}>
    <header className="flowchart-bar">
      <div className="flowchart-title"><Icon name="diagram" size={20} /><h2 id="flowchart-title">Mermaid flowchart</h2></div>
      <div className="flowchart-actions">
        <button type="button" onClick={() => setConfirmReset(true)} disabled={!chart.nodes.length || confirmReset}>New diagram</button>
        <button className="icon-button" type="button" title="Close flowchart" aria-label="Close flowchart" onClick={() => dismiss()}><Icon name="close" /></button>
      </div>
    </header>
    {confirmReset && <div className="flowchart-confirm" role="group" aria-label="Start a new diagram">
      <span>Clear the current flowchart and start a new one?</span>
      <button type="button" ref={confirmCancel} onClick={() => setConfirmReset(false)}>Cancel</button>
      <button type="button" onClick={reset}>Clear diagram</button>
    </div>}
    <div className="flowchart-workspace">
      <aside className="flowchart-tools" aria-label="Flowchart tools">
        <section className="flowchart-panel">
          <h3>Shapes</h3>
          {shapes.map((shape) => <button type="button" className="flowchart-list-button" key={shape} onClick={() => addShape(shape)}>
            <i className={`flowchart-shape-icon ${shape}`} aria-hidden="true" />{shapeNames[shape]}
          </button>)}
          <button type="button" ref={connectButton} className={`flowchart-list-button flowchart-connect${connecting ? ' selected' : ''}`}
            aria-pressed={connecting} disabled={chart.nodes.length < 2}
            onClick={() => { setConnecting(!connecting); setFirstNode(null); setMessage(''); }}>
            <Icon name="link" size={15} />Connect
          </button>
        </section>
        <section className="flowchart-panel flowchart-outline">
          <h3>Outline</h3>
          {!chart.nodes.length && <p className="muted">No shapes yet.</p>}
          {chart.nodes.map((item) => <button type="button" className="flowchart-list-button" key={item.id}
            aria-pressed={node?.id === item.id || firstNode === item.id} title={nodeLabel(item)} onClick={() => selectNode(item)}>
            <i className={`flowchart-shape-icon ${item.shape}`} aria-hidden="true" /><span>{nodeLabel(item)}</span>
          </button>)}
          {chart.arrows.length > 0 && <><hr /><h4>Arrows</h4></>}
          {chart.arrows.map((item) => <button type="button" className="flowchart-list-button" key={arrowKey(item)}
            aria-pressed={arrow === item} title={arrowLabel(item)} onClick={() => selectArrow(item)}>
            <span aria-hidden="true">→</span><span>{item.label.trim() || arrowLabel(item)}</span>
          </button>)}
        </section>
      </aside>
      <FlowchartCanvas chart={chart} camera={camera} setCamera={setCamera} selectedNode={node?.id}
        selectedArrow={arrow && arrowKey(arrow)} connecting={connecting} connectionStart={firstNode}
        selectNode={selectNode} selectArrow={selectArrow} clearSelection={() => setSelection(null)}
        moveNode={(id: number, point: Point) => updateNode(id, point)}
        loadExample={(example) => { setChart(example); setSelection(null); }} />
      <aside className="flowchart-inspector" aria-label="Flowchart details">
        <section className="flowchart-panel flowchart-properties">
          <div className="flowchart-panel-heading"><h3>Properties</h3>
            {(node || arrow) && <button type="button" onClick={removeSelection}>{node ? 'Delete shape' : 'Delete arrow'}</button>}
          </div>
          {node && <>
            <label>Node label<input value={node.label} placeholder={shapeNames[node.shape]} maxLength={labelLimit}
              onChange={(event) => updateNode(node.id, { label: event.target.value })} /></label>
            <label>Shape<select value={node.shape} onChange={(event) => updateNode(node.id, { shape: event.target.value as Shape })}>
              {shapes.map((shape) => <option key={shape} value={shape}>{shapeNames[shape]}</option>)}
            </select></label>
            <div className="flowchart-move" role="group" aria-label="Move shape">
              {moves.map(({ label, symbol, x, y }) => <button type="button" key={label} aria-label={label}
                title={label} onClick={() => updateNode(node.id, { x: node.x + x, y: node.y + y })}>{symbol}</button>)}
            </div>
          </>}
          {arrow && <>
            <p className="muted">{arrowLabel(arrow)}</p>
            <label>Arrow label<input value={arrow.label} maxLength={labelLimit} onChange={(event) => {
              const label = event.target.value;
              setChart((current) => ({ ...current, arrows: current.arrows.map((item) =>
                item.from === arrow.from && item.to === arrow.to ? { ...item, label } : item) }));
            }} /></label>
          </>}
          {!node && !arrow && <p className="muted">Select a shape or arrow to edit it.</p>}
        </section>
        <section className="flowchart-panel flowchart-source">
          <h3 id="flowchart-source-title">Mermaid source</h3>
          <label>Export layout<select value={chart.direction} onChange={(event) => setChart({ ...chart, direction: event.target.value as Direction })}>
            <option value="TD">Top down</option><option value="LR">Left to right</option>
          </select></label>
          <textarea readOnly value={source} spellCheck={false} wrap="off" aria-labelledby="flowchart-source-title" />
        </section>
      </aside>
    </div>
    <footer className="flowchart-bar flowchart-footer">
      <p className={error || tooLarge ? 'flowchart-error' : 'muted'} role="status">
        {error || (tooLarge ? 'The diagram exceeds NoteSimple’s 100,000-character limit.' : message || guidance)}
      </p>
      <div className="flowchart-actions">
        <button type="button" onClick={() => void copy()} disabled={!canOutput}><Icon name="copy" size={15} />Copy code</button>
        <button type="button" ref={exportButton} onClick={() => void exportSource()} disabled={!canOutput || exporting}><Icon name="export" size={15} />Export .mmd…</button>
        <button type="button" className="primary" disabled={!canOutput || !canInsert} onClick={() => {
          const failure = onInsert(source);
          if (failure) setError(failure);
          else dismiss(true);
        }}>Insert into note</button>
      </div>
    </footer>
  </dialog>;
}
