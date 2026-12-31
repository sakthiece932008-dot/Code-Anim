import { Component, memo, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  RotateCcw,
  Scan,
  Sparkles,
  Wrench,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppState, ErrorHelpReport, ExecutionMode, SceneData, TraceDocument } from '../types/trace';
import type { ReconstructedFrame } from '../lib/replayEngine';
import type {
  ReconstructedArray,
  ReconstructedArrayCell,
  ReconstructedGraph,
  ReconstructedHashTable,
  ReconstructedLinkedList,
  ReconstructedObject,
  ReconstructedSet,
  ReconstructedStructure,
  ReconstructedTree,
} from '../lib/structureReconstructor';
import { buildAnimationFrame } from '../lib/animationAdapter';
import { buildStepExplanationBreakdown, STARTER_EXAMPLES, type CodeExample } from '../lib/explain';
import { GenericOperationStage } from './GenericOperationStage';
import {
  synthesizeUniversalScene,
  type UniversalVisualScene,
} from '../lib/universalVisualEngine';
import { UniversalSceneRenderer } from './UniversalSceneRenderer';

class CanvasErrorBoundary extends Component<
  { children: ReactNode; onBackToEditor: () => void; onRetry: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled cleanly in fallback UI without crashing the app or losing user code
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 space-y-2.5 text-xs">
          <div className="font-semibold text-red-700 dark:text-red-300">Could not display this animation</div>
          <p className="leading-relaxed">
            The animation view ran into an internal problem. Your code is safe — try again or go back to the editor.
          </p>
          <details className="text-[11px] ca-text-muted">
            <summary className="cursor-pointer underline">Details</summary>
            <pre className="mt-1 p-2 rounded ca-surface-2 font-mono whitespace-pre-wrap break-all">
              {this.state.error.message}
            </pre>
          </details>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onRetry();
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onBackToEditor();
              }}
              className="px-3 py-1.5 rounded-lg border border-[var(--ca-border-strong)] cursor-pointer"
            >
              Back to Code
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface VisualizerCanvasProps {
  appState: AppState;
  languageLabel: string;
  sourceCode: string;
  traceDocument?: TraceDocument | null;
  currentStepIndex?: number;
  totalSteps?: number;
  activeExecutionMode?: ExecutionMode;
  programPurpose?: string;
  effectiveTheme?: 'dark' | 'light';
  aiVisualScene?: UniversalVisualScene | null;
  frame: ReconstructedFrame | null;
  prevFrame: ReconstructedFrame | null;
  errorMessage: string | null;
  errorHelp: ErrorHelpReport | null;
  errorHelpLoading?: boolean;
  traceWarning: string | null;
  onSelectExample: (example: CodeExample) => void;
  onApplySuggestedFix: (fixedCode: string) => void;
  onAskTutorAboutError?: (errorSummary: string) => void;
  onRetryVisualize: () => void;
  onCancelTrace: () => void;
  onBackToEditor: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  compactMode?: boolean;
  embedded?: boolean;
}

interface InspectedElement {
  title: string;
  value: string;
  status: string;
  extra?: string;
}

function computeSimpleDiff(original: string, suggested: string): Array<{ kind: 'same' | 'del' | 'add'; text: string }> {
  const oldLines = original.split('\n');
  const newLines = suggested.split('\n');
  const maxLen = Math.max(oldLines.length, newLines.length);
  const diff: Array<{ kind: 'same' | 'del' | 'add'; text: string }> = [];
  for (let i = 0; i < maxLen && diff.length < 28; i++) {
    const a = oldLines[i];
    const b = newLines[i];
    if (a === b && a !== undefined) {
      diff.push({ kind: 'same', text: a });
    } else {
      if (a !== undefined) diff.push({ kind: 'del', text: a });
      if (b !== undefined) diff.push({ kind: 'add', text: b });
    }
  }
  return diff;
}

const TreeRenderer = memo(function TreeRenderer({
  tree,
  isDark,
  onInspect,
}: {
  tree: ReconstructedTree;
  isDark: boolean;
  onInspect: (item: InspectedElement) => void;
}) {
  const getX = (x: number) => x * 62 + 36;
  const getY = (y: number) => y * 70 + 36;
  const svgWidth = Math.max(140, tree.width * 62 + 24);
  const svgHeight = Math.max(96, tree.height * 70 + 24);
  const byId = new Map(tree.nodes.map((n) => [n.objectId, n]));
  const edgeStroke = isDark ? '#64748b' : '#94a3b8';
  const baseFill = isDark ? '#1e293b' : '#f1f5f9';
  const labelFill = isDark ? '#f8fafc' : '#0f172a';
  const subFill = isDark ? '#94a3b8' : '#475569';

  return (
    <div className="overflow-x-auto py-1">
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label={`${tree.treeVariant} tree`}
        className="block mx-auto"
      >
        {tree.edges.map((edge) => {
          const from = byId.get(edge.fromId);
          const to = byId.get(edge.toId);
          if (!from || !to) return null;
          const midX = (getX(from.x) + getX(to.x)) / 2;
          const midY = (getY(from.y) + getY(to.y)) / 2;
          return (
            <g key={`${edge.fromId}-${edge.toId}-${edge.label || ''}`}>
              <line
                x1={getX(from.x)}
                y1={getY(from.y)}
                x2={getX(to.x)}
                y2={getY(to.y)}
                stroke={edgeStroke}
                strokeWidth={2}
              />
              {edge.label && (
                <text x={midX} y={midY - 4} fill={subFill} fontSize={9.5} textAnchor="middle">
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}
        {tree.nodes.map((node) => {
          const cx = getX(node.x);
          const cy = getY(node.y);
          const isNew = node.status === 'new';
          const isChanged = node.status === 'changed';
          const fill = isNew ? (isDark ? '#059669' : '#d1fae5') : isChanged ? (isDark ? '#b45309' : '#fef3c7') : baseFill;
          const stroke = isNew ? '#10b981' : isChanged ? '#f59e0b' : '#6366f1';
          return (
            <g
              key={node.objectId}
              onClick={() =>
                onInspect({
                  title: node.pointers.length > 0 ? node.pointers.join(', ') : 'Tree item',
                  value: node.display,
                  status: isNew ? 'New' : isChanged ? 'Changed' : 'Same',
                  extra: node.metaTag,
                })
              }
              className={`cursor-pointer ${isNew ? 'ca-svg-node-new' : isChanged ? 'ca-svg-node-chg' : ''}`}
            >
              <circle
                cx={cx}
                cy={cy}
                r={21}
                fill={fill}
                stroke={stroke}
                strokeWidth={isNew || isChanged ? 2.5 : 2}
              />
              <text
                x={cx}
                y={cy}
                fill={labelFill}
                fontSize={12}
                fontWeight={600}
                textAnchor="middle"
                dominantBaseline="central"
                className="font-mono"
              >
                {node.display.slice(0, 6)}
              </text>
              {node.pointers.length > 0 && (
                <text x={cx} y={cy + 30} fill={subFill} fontSize={9.5} textAnchor="middle">
                  {node.pointers.join(', ')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
});

const HeapRenderer = memo(function HeapRenderer({
  arr,
  isDark,
  onInspect,
}: {
  arr: ReconstructedArray;
  isDark: boolean;
  onInspect: (item: InspectedElement) => void;
}) {
  const cells = arr.cells.slice(0, 31);
  if (cells.length === 0) {
    return <span className="text-xs ca-text-muted">Empty list</span>;
  }
  const levels = Math.floor(Math.log2(cells.length)) + 1;
  const width = Math.max(220, Math.pow(2, Math.min(levels, 4)) * 52);
  const height = levels * 62 + 32;
  const baseFill = isDark ? '#1e293b' : '#f1f5f9';
  const labelFill = isDark ? '#f8fafc' : '#0f172a';

  const getPos = (idx: number) => {
    const level = Math.floor(Math.log2(idx + 1));
    const indexInLevel = idx - (Math.pow(2, level) - 1);
    const slots = Math.pow(2, level);
    const x = ((indexInLevel + 0.5) / slots) * width;
    const y = level * 60 + 28;
    return { x, y };
  };

  return (
    <div className="space-y-2.5">
      <div className="overflow-x-auto">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block mx-auto">
          {cells.map((_, idx) => {
            if (idx === 0) return null;
            const parentIdx = Math.floor((idx - 1) / 2);
            const p = getPos(parentIdx);
            const c = getPos(idx);
            return (
              <line
                key={`e-${idx}`}
                x1={p.x}
                y1={p.y}
                x2={c.x}
                y2={c.y}
                stroke={isDark ? '#64748b' : '#94a3b8'}
                strokeWidth={1.75}
              />
            );
          })}
          {cells.map((cell) => {
            const pos = getPos(cell.index);
            const isNew = cell.status === 'new';
            const isChanged = cell.status === 'changed';
            return (
              <g
                key={cell.index}
                onClick={() =>
                  onInspect({
                    title: `${arr.names[0]} slot ${cell.index}`,
                    value: cell.display,
                    status: isNew ? 'New' : isChanged ? 'Changed' : 'Same',
                  })
                }
                className="cursor-pointer"
              >
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={18}
                  fill={isNew ? (isDark ? '#059669' : '#d1fae5') : isChanged ? (isDark ? '#b45309' : '#fef3c7') : baseFill}
                  stroke={isNew ? '#10b981' : isChanged ? '#f59e0b' : '#0ea5e9'}
                  strokeWidth={2}
                />
                <text
                  x={pos.x}
                  y={pos.y}
                  fill={labelFill}
                  fontSize={11}
                  fontWeight={600}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="font-mono"
                >
                  {cell.display.slice(0, 5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <ArrayRow cells={arr.cells} totalLength={arr.totalLength} onInspect={onInspect} prefix={arr.names[0]} />
    </div>
  );
});

const GraphRenderer = memo(function GraphRenderer({
  graph,
  isDark,
  onInspect,
}: {
  graph: ReconstructedGraph;
  isDark: boolean;
  onInspect: (item: InspectedElement) => void;
}) {
  const count = Math.max(1, graph.nodes.length);
  const radius = Math.min(130, Math.max(56, count * 16));
  const width = radius * 2 + 124;
  const height = radius * 2 + 100;
  const centerX = width / 2;
  const centerY = height / 2;

  const positions = new Map<string, { x: number; y: number }>();
  graph.nodes.forEach((node, idx) => {
    const angle = (2 * Math.PI * idx) / count - Math.PI / 2;
    positions.set(node.id, {
      x: centerX + (count === 1 ? 0 : radius * Math.cos(angle)),
      y: centerY + (count === 1 ? 0 : radius * Math.sin(angle)),
    });
  });

  const markerId = `arrow-${graph.objectId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const edgeStroke = isDark ? '#64748b' : '#94a3b8';
  const baseFill = isDark ? '#1e293b' : '#f1f5f9';
  const labelFill = isDark ? '#f8fafc' : '#0f172a';

  return (
    <div className="overflow-x-auto py-1">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Connected map"
        className="block mx-auto"
      >
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 10 10"
            refX="22"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={edgeStroke} />
          </marker>
        </defs>

        {graph.edges.map((edge, idx) => {
          const from = positions.get(edge.fromId);
          const to = positions.get(edge.toId);
          if (!from || !to) return null;

          if (edge.fromId === edge.toId) {
            return (
              <circle
                key={`${edge.fromId}-self-${idx}`}
                cx={from.x + 18}
                cy={from.y - 18}
                r={12}
                fill="none"
                stroke={edgeStroke}
                strokeWidth={1.75}
              />
            );
          }

          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          return (
            <g key={`${edge.fromId}-${edge.toId}-${idx}`}>
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={edgeStroke}
                strokeWidth={1.75}
                markerEnd={graph.isDirected && edge.directed ? `url(#${markerId})` : undefined}
              />
              {edge.label && (
                <text
                  x={midX}
                  y={midY - 6}
                  fill={isDark ? '#fbbf24' : '#b45309'}
                  fontSize={10}
                  fontWeight={600}
                  textAnchor="middle"
                  className="font-mono"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}

        {graph.nodes.map((node) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const fill = node.visited
            ? isDark ? '#059669' : '#d1fae5'
            : node.status === 'new'
              ? isDark ? '#0284c7' : '#e0f2fe'
              : baseFill;
          const stroke = node.visited ? '#10b981' : node.status === 'changed' ? '#f59e0b' : '#0ea5e9';

          return (
            <g
              key={node.id}
              onClick={() =>
                onInspect({
                  title: `Point ${node.label}`,
                  value: node.visited ? 'Visited' : 'Not visited yet',
                  status: node.status === 'new' ? 'New' : node.status === 'changed' ? 'Changed' : 'Connected',
                })
              }
              className="cursor-pointer"
            >
              <circle cx={pos.x} cy={pos.y} r={20} fill={fill} stroke={stroke} strokeWidth={node.visited ? 2.5 : 2} />
              <text
                x={pos.x}
                y={pos.y}
                fill={labelFill}
                fontSize={12}
                fontWeight={600}
                textAnchor="middle"
                dominantBaseline="central"
                className="font-mono"
              >
                {node.label.slice(0, 6)}
              </text>
              {node.visited && (
                <text
                  x={pos.x}
                  y={pos.y + 30}
                  fill={isDark ? '#34d399' : '#047857'}
                  fontSize={9.5}
                  fontWeight={600}
                  textAnchor="middle"
                >
                  Visited
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
});

const LARGE_ARRAY_DOM_THRESHOLD = 64;

function buildWindowedCells(
  cells: ReconstructedArrayCell[]
): Array<{ type: 'cell'; cell: ReconstructedArrayCell } | { type: 'gap'; skipped: number; key: string }> {
  if (cells.length <= LARGE_ARRAY_DOM_THRESHOLD) {
    return cells.map((cell) => ({ type: 'cell', cell }));
  }
  const keepIndices = new Set<number>();
  for (let i = 0; i < Math.min(24, cells.length); i++) keepIndices.add(i);
  for (let i = Math.max(0, cells.length - 8); i < cells.length; i++) keepIndices.add(i);
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].status !== 'unchanged') keepIndices.add(i);
  }
  const sorted = [...keepIndices].sort((a, b) => a - b);
  const out: Array<{ type: 'cell'; cell: ReconstructedArrayCell } | { type: 'gap'; skipped: number; key: string }> = [];
  let prev = -1;
  for (const idx of sorted) {
    if (prev !== -1 && idx - prev > 1) {
      out.push({ type: 'gap', skipped: idx - prev - 1, key: `gap-${prev}-${idx}` });
    }
    out.push({ type: 'cell', cell: cells[idx] });
    prev = idx;
  }
  return out;
}

const ArrayRow = memo(function ArrayRow({
  cells,
  totalLength,
  isSwapEvent,
  prefix,
  onInspect,
}: {
  cells: ReconstructedArrayCell[];
  totalLength?: number;
  isSwapEvent?: boolean;
  prefix?: string;
  onInspect: (item: InspectedElement) => void;
}) {
  if (cells.length === 0) {
    return (
      <div className="inline-flex items-center px-3 py-2 rounded-lg border border-dashed border-[var(--ca-border-strong)] text-xs ca-text-muted">
        Empty list
      </div>
    );
  }
  const items = buildWindowedCells(cells);
  const extraTruncated =
    totalLength !== undefined && totalLength > cells.length ? totalLength - cells.length : 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.map((item) =>
        item.type === 'gap' ? (
          <div
            key={item.key}
            className="px-2.5 py-2 rounded-lg border border-dashed border-[var(--ca-border-strong)] text-[11px] ca-text-muted tabular-nums"
          >
            {item.skipped} unchanged
          </div>
        ) : (
          <button
            type="button"
            key={item.cell.index}
            onClick={() =>
              onInspect({
                title: `${prefix || 'list'} slot ${item.cell.index}`,
                value: item.cell.display,
                status:
                  item.cell.status === 'new'
                    ? 'New'
                    : item.cell.status === 'changed'
                      ? isSwapEvent
                        ? 'Swapped'
                        : 'Changed'
                      : 'Same',
              })
            }
            className={`min-w-[54px] rounded-lg border text-center overflow-hidden cursor-pointer transition-transform hover:scale-[1.03] ${
              item.cell.status === 'new'
                ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
                : item.cell.status === 'changed'
                  ? isSwapEvent
                    ? 'border-sky-500/70 bg-sky-500/12 ca-anim-chg'
                    : 'border-amber-500/75 bg-amber-500/12 ca-anim-chg'
                  : 'border-[var(--ca-border-strong)] ca-surface'
            }`}
          >
            <div className="text-[10px] ca-text-muted border-b border-[var(--ca-border)] px-2 py-0.5 tabular-nums flex items-center justify-center gap-1">
              <span>{item.cell.index}</span>
              {item.cell.status === 'new' && (
                <span className="text-emerald-700 dark:text-emerald-300 font-semibold">new</span>
              )}
              {item.cell.status === 'changed' && (
                <span className={isSwapEvent ? 'text-sky-700 dark:text-sky-300 font-semibold' : 'text-amber-800 dark:text-amber-300 font-semibold'}>
                  {isSwapEvent ? 'swap' : 'chg'}
                </span>
              )}
            </div>
            <div className="px-2.5 py-2 font-mono text-sm font-semibold tabular-nums">
              {item.cell.display}
            </div>
          </button>
        )
      )}
      {extraTruncated > 0 && (
        <div className="px-2.5 py-2 rounded-lg border border-dashed border-[var(--ca-border-strong)] text-xs ca-text-muted tabular-nums">
          and {extraTruncated} more
        </div>
      )}
    </div>
  );
});

const StackRenderer = memo(function StackRenderer({
  arr,
  onInspect,
}: {
  arr: ReconstructedArray;
  onInspect: (item: InspectedElement) => void;
}) {
  if (arr.cells.length === 0) {
    return (
      <div className="inline-flex items-center px-3 py-2 rounded-lg border border-dashed border-[var(--ca-border-strong)] text-xs ca-text-muted">
        Empty stack
      </div>
    );
  }
  const topToBottom = [...arr.cells].reverse().slice(0, 16);
  return (
    <div className="flex flex-col items-start gap-1.5">
      {topToBottom.map((cell, revIdx) => {
        const isTop = revIdx === 0;
        return (
          <div key={cell.index} className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onInspect({
                  title: `${arr.names[0]} slot ${cell.index}`,
                  value: cell.display,
                  status: isTop ? 'Top of stack' : cell.status === 'new' ? 'New' : cell.status === 'changed' ? 'Changed' : 'Same',
                })
              }
              className={`min-w-[100px] px-3.5 py-2 rounded-lg border font-mono text-xs text-center cursor-pointer ${
                cell.status === 'new'
                  ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
                  : cell.status === 'changed'
                    ? 'border-amber-500/75 bg-amber-500/12 ca-anim-chg'
                    : isTop
                      ? 'border-sky-500/70 bg-sky-500/12'
                      : 'border-[var(--ca-border-strong)] ca-surface'
              }`}
            >
              {cell.display}
            </button>
            {isTop && (
              <span className="text-xs font-medium text-sky-700 dark:text-sky-300">
                ← top
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});

const QueueRenderer = memo(function QueueRenderer({
  arr,
  onInspect,
}: {
  arr: ReconstructedArray;
  onInspect: (item: InspectedElement) => void;
}) {
  if (arr.cells.length === 0) {
    return (
      <div className="inline-flex items-center px-3 py-2 rounded-lg border border-dashed border-[var(--ca-border-strong)] text-xs ca-text-muted">
        Empty line (queue)
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 pr-0.5">Front →</span>
      {arr.cells.slice(0, 32).map((cell) => (
        <button
          type="button"
          key={cell.index}
          onClick={() =>
            onInspect({
              title: `${arr.names[0]} slot ${cell.index}`,
              value: cell.display,
              status: cell.status === 'new' ? 'New' : cell.status === 'changed' ? 'Changed' : 'Waiting in line',
            })
          }
          className={`min-w-[48px] px-3 py-1.5 rounded-lg border font-mono text-xs font-semibold cursor-pointer ${
            cell.status === 'new'
              ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
              : cell.status === 'changed'
                ? 'border-amber-500/75 bg-amber-500/12 ca-anim-chg'
                : 'border-[var(--ca-border-strong)] ca-surface'
          }`}
        >
          {cell.display}
        </button>
      ))}
      <span className="text-xs font-medium text-amber-800 dark:text-amber-300 pl-0.5">← Back</span>
    </div>
  );
});

const ArrayRenderer = memo(function ArrayRenderer({
  arr,
  isDark,
  isSwapEvent,
  onInspect,
}: {
  arr: ReconstructedArray;
  isDark: boolean;
  isSwapEvent: boolean;
  onInspect: (item: InspectedElement) => void;
}) {
  if (arr.roleHint === 'stack') return <StackRenderer arr={arr} onInspect={onInspect} />;
  if (arr.roleHint === 'queue' || arr.roleHint === 'deque' || arr.roleHint === 'circular-queue') {
    return <QueueRenderer arr={arr} onInspect={onInspect} />;
  }
  if (arr.roleHint === 'heap') return <HeapRenderer arr={arr} isDark={isDark} onInspect={onInspect} />;
  if (arr.isMatrix && arr.rows) {
    return (
      <div className="space-y-1.5">
        {arr.rows.map((row, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <span className="text-[11px] ca-text-muted w-12 text-right tabular-nums shrink-0">
              Row {idx + 1}
            </span>
            <ArrayRow
              cells={row}
              isSwapEvent={isSwapEvent}
              prefix={`${arr.names[0]} row ${idx + 1}`}
              onInspect={onInspect}
            />
          </div>
        ))}
      </div>
    );
  }
  return (
    <ArrayRow
      cells={arr.cells}
      totalLength={arr.totalLength}
      isSwapEvent={isSwapEvent}
      prefix={arr.names[0]}
      onInspect={onInspect}
    />
  );
});

const SetRenderer = memo(function SetRenderer({
  setObj,
  onInspect,
}: {
  setObj: ReconstructedSet;
  onInspect: (item: InspectedElement) => void;
}) {
  if (setObj.items.length === 0) {
    return <span className="text-xs ca-text-muted">No items yet</span>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {setObj.items.slice(0, 48).map((item, idx) => (
        <button
          type="button"
          key={`${item.display}-${idx}`}
          onClick={() =>
            onInspect({
              title: setObj.names[0],
              value: item.display,
              status: item.status === 'new' ? 'Just added' : 'In this group',
            })
          }
          className={`px-3 py-1.5 rounded-lg border font-mono text-xs font-semibold cursor-pointer ${
            item.status === 'new'
              ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
              : 'border-[var(--ca-border-strong)] ca-surface'
          }`}
        >
          {item.display}
        </button>
      ))}
    </div>
  );
});

const HashTableRenderer = memo(function HashTableRenderer({
  table,
  onInspect,
}: {
  table: ReconstructedHashTable;
  onInspect: (item: InspectedElement) => void;
}) {
  if (table.entries.length === 0) {
    return <span className="text-xs ca-text-muted">Empty table</span>;
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
      {table.entries.map((entry) => (
        <button
          type="button"
          key={entry.key}
          onClick={() =>
            onInspect({
              title: `${table.names[0]}["${entry.key}"]`,
              value: entry.display,
              status: entry.status === 'new' ? 'New' : entry.status === 'changed' ? 'Changed' : 'Same',
            })
          }
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left cursor-pointer ${
            entry.status === 'new'
              ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
              : entry.status === 'changed'
                ? 'border-amber-500/75 bg-amber-500/12 ca-anim-chg'
                : 'border-[var(--ca-border-strong)] ca-surface'
          }`}
        >
          <span className="text-indigo-700 dark:text-indigo-300 font-semibold font-mono truncate">{entry.key}</span>
          <span aria-hidden="true" className="ca-text-muted">→</span>
          <span className="font-mono tabular-nums truncate">{entry.display}</span>
        </button>
      ))}
    </div>
  );
});

const LinkedListRenderer = memo(function LinkedListRenderer({
  list,
  onInspect,
}: {
  list: ReconstructedLinkedList;
  onInspect: (item: InspectedElement) => void;
}) {
  const arrow = list.isDoublyLinked ? '⇄' : '→';
  return (
    <div className="flex flex-wrap items-center gap-2">
      {list.nodes.map((node, idx) => (
        <div key={node.objectId} className="flex items-center gap-2">
          {idx > 0 && (
            <span aria-hidden="true" className="ca-text-muted text-sm">
              {arrow}
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              onInspect({
                title: node.pointers.length > 0 ? node.pointers.join(', ') : `Item ${idx + 1}`,
                value: node.display,
                status: node.status === 'new' ? 'New' : node.status === 'changed' ? 'Changed' : 'Same',
              })
            }
            className={`min-w-[56px] px-3 py-2 rounded-lg border font-mono text-center cursor-pointer ${
              node.status === 'new'
                ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
                : node.status === 'changed'
                  ? 'border-amber-500/75 bg-amber-500/12 ca-anim-chg'
                  : 'border-[var(--ca-border-strong)] ca-surface'
            }`}
          >
            <div className="text-xs font-semibold">{node.display}</div>
            {node.pointers.length > 0 && (
              <div className="text-[10px] ca-text-muted mt-0.5 font-sans">
                {node.pointers.join(', ')}
              </div>
            )}
          </button>
        </div>
      ))}
      <span className="text-xs ca-text-muted pl-1">
        {list.cycleTargetId ? (list.isCircular ? '(loops back to start)' : '(loops back)') : '→ end'}
      </span>
    </div>
  );
});

const ObjectRenderer = memo(function ObjectRenderer({ obj }: { obj: ReconstructedObject }) {
  if (obj.fields.length === 0) {
    return <span className="text-xs ca-text-muted">Empty item</span>;
  }
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
      {obj.fields.map((field) => (
        <div key={field.key} className="contents">
          <span className="text-indigo-700 dark:text-indigo-300 font-medium font-mono">{field.key}</span>
          <span
            className={`px-1.5 py-0.5 rounded font-mono ${
              field.status === 'changed' || field.status === 'new'
                ? 'bg-amber-500/15 text-amber-900 dark:text-amber-200 ca-anim-chg'
                : ''
            }`}
          >
            {field.display}
          </span>
        </div>
      ))}
    </div>
  );
});

function SceneView({ scene }: { scene: SceneData }) {
  const width = Math.min(Math.max(120, Number(scene.w) || 300), 600);
  const height = Math.min(Math.max(80, Number(scene.h) || 200), 500);
  const safeColor = (c?: string) =>
    c && /^#[0-9a-fA-F]{3,8}$|^[a-zA-Z]{3,20}$/.test(c) ? c : '#3b82f6';

  return (
    <div className="rounded-xl border ca-surface-2 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold">Visual Output</span>
        <span className="text-[11px] ca-text-muted tabular-nums">
          {width} × {height}
        </span>
      </div>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="max-w-full h-auto rounded-lg bg-white border border-[var(--ca-border-strong)]"
        role="img"
        aria-label="Program visual output"
      >
        {scene.items.slice(0, 80).map((it, idx) => {
          const x = Number(it.x) || 0;
          const y = Number(it.y) || 0;
          if (it.t === 'circle') {
            return <circle key={idx} cx={x} cy={y} r={Number(it.r) || 10} fill={safeColor(it.color)} />;
          }
          if (it.t === 'line') {
            return (
              <line
                key={idx}
                x1={x}
                y1={y}
                x2={Number(it.x2) || 0}
                y2={Number(it.y2) || 0}
                stroke={safeColor(it.color)}
                strokeWidth={2}
              />
            );
          }
          if (it.t === 'text') {
            return (
              <text
                key={idx}
                x={x}
                y={y}
                fill={safeColor(it.color || '#111827')}
                fontSize={13}
                fontWeight={600}
                textAnchor="start"
                dominantBaseline="central"
              >
                {it.text || ''}
              </text>
            );
          }
          const w = Number(it.w) || 80;
          const h = Number(it.h) || 30;
          const isBtn = it.t === 'button';
          return (
            <g key={idx}>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={isBtn ? 6 : 0}
                fill={isBtn ? '#e5e7eb' : safeColor(it.color)}
                stroke={isBtn ? '#6b7280' : 'none'}
              />
              {it.text && (
                <text
                  x={x + w / 2}
                  y={y + h / 2}
                  fill="#111827"
                  fontSize={12}
                  fontWeight={600}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {it.text}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function getFriendlyStructureSubtitle(struct: ReconstructedStructure): string {
  switch (struct.kind) {
    case 'array':
      if (struct.roleHint === 'stack') return `Stack · ${struct.totalLength} item${struct.totalLength === 1 ? '' : 's'}`;
      if (struct.roleHint === 'queue' || struct.roleHint === 'deque' || struct.roleHint === 'circular-queue') {
        return `Queue · ${struct.totalLength} item${struct.totalLength === 1 ? '' : 's'}`;
      }
      if (struct.isMatrix) return `Grid · ${struct.rows?.length || 0} rows`;
      return `List · ${struct.totalLength} item${struct.totalLength === 1 ? '' : 's'}`;
    case 'set':
      return `Unique group · ${struct.totalLength} item${struct.totalLength === 1 ? '' : 's'}`;
    case 'hash-table':
      return `Key-value table · ${struct.entries.length} entr${struct.entries.length === 1 ? 'y' : 'ies'}`;
    case 'tree':
      return 'Tree';
    case 'linked-list':
      return struct.isCircular ? 'Looping connected list' : 'Connected list';
    case 'graph':
      return `Connected map · ${struct.nodes.length} points, ${struct.edges.length} links`;
    case 'object':
      return struct.className ? `${struct.className} details` : 'Grouped values';
  }
}

export function VisualizerCanvas({
  appState,
  languageLabel,
  sourceCode,
  traceDocument = null,
  currentStepIndex = 0,
  totalSteps = 0,
  activeExecutionMode = 'real',
  programPurpose,
  effectiveTheme = 'dark',
  aiVisualScene = null,
  frame,
  prevFrame,
  errorMessage,
  errorHelp,
  errorHelpLoading,
  traceWarning,
  onSelectExample,
  onApplySuggestedFix,
  onAskTutorAboutError,
  onRetryVisualize,
  onCancelTrace,
  onBackToEditor,
  isFullscreen = false,
  onToggleFullscreen,
  compactMode = false,
  embedded = false,
}: VisualizerCanvasProps) {
  const [focusedStructureId, setFocusedStructureId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [inspected, setInspected] = useState<InspectedElement | null>(null);
  const [showFixDiff, setShowFixDiff] = useState(false);
  const [rejectedFixError, setRejectedFixError] = useState<string | null>(null);
  const [showExtraVisuals, setShowExtraVisuals] = useState(false);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const isDark = effectiveTheme === 'dark';
  const primitives = frame?.workspace.primitives || [];
  const structures = frame?.workspace.structures || [];
  const codeLines = useMemo(() => sourceCode.split('\n'), [sourceCode]);
  const activeSourceLine = frame ? (codeLines[frame.line - 1] || '').trim() : '';

  const stepSummary = useMemo(() => {
    if (appState !== 'VISUALIZER' || !frame) return '';
    const breakdown = buildStepExplanationBreakdown({
      event: frame.event,
      prevEvent: prevFrame?.event ?? null,
      step: frame.step,
      prevStep: prevFrame?.step ?? null,
      codeLines,
      programPurpose: programPurpose || 'Runs your program one line at a time.',
      isFinalStep: totalSteps > 0 && currentStepIndex === totalSteps - 1,
      stoppedEarly: Boolean(traceWarning),
    });
    return breakdown.whatIsHappeningNow || frame.explanation || 'Running this line of code.';
  }, [appState, frame, prevFrame, codeLines, programPurpose, totalSteps, currentStepIndex, traceWarning]);

  const animationContract = useMemo(
    () => (frame ? buildAnimationFrame(frame, prevFrame) : null),
    [frame, prevFrame]
  );

  const universalScene = useMemo(() => {
    if (appState !== 'VISUALIZER' || !frame) return null;
    return synthesizeUniversalScene({
      sourceCode,
      traceDocument,
      currentStepIndex,
      frame,
      prevFrame,
      aiVisualScene,
    });
  }, [appState, sourceCode, traceDocument, currentStepIndex, frame, prevFrame, aiVisualScene]);

  // Progressive disclosure: show up to 1 primary adaptive panel by default when structures or variables
  // are already visible so students see a calm, focused animation instead of a crowded technical dashboard.
  const { primaryScene, extraScene } = useMemo(() => {
    if (!universalScene || universalScene.panels.length === 0) {
      return { primaryScene: null, extraScene: null };
    }
    const maxDefault = structures.length > 0 || primitives.length > 0 ? 1 : 2;
    if (universalScene.panels.length <= maxDefault) {
      return { primaryScene: universalScene, extraScene: null };
    }
    return {
      primaryScene: { ...universalScene, panels: universalScene.panels.slice(0, maxDefault) },
      extraScene: { ...universalScene, domainLabel: undefined, panels: universalScene.panels.slice(maxDefault) },
    };
  }, [universalScene, structures.length, primitives.length]);

  const activeFocusId =
    focusedStructureId && structures.some((s) => s.objectId === focusedStructureId)
      ? focusedStructureId
      : null;

  const visibleStructures = activeFocusId
    ? structures.filter((s) => s.objectId === activeFocusId)
    : structures;

  const isSwapEvent = frame?.eventType === 'array_swap';

  const toggleCollapse = (oid: string) => {
    setCollapsedIds((prev) => ({ ...prev, [oid]: !prev[oid] }));
  };

  const handleZoomIn = () => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const handleFitToScreen = () => {
    const vp = viewportRef.current;
    const ct = contentRef.current;
    if (!vp || !ct) {
      handleResetView();
      return;
    }
    const vw = Math.max(1, vp.clientWidth - 24);
    const vh = Math.max(1, vp.clientHeight - 24);
    const cw = Math.max(1, ct.scrollWidth);
    const ch = Math.max(1, ct.scrollHeight);
    const fitted = Math.min(1.25, Math.max(0.55, Math.min(vw / cw, vh / ch)));
    setZoom(Number(fitted.toFixed(2)));
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (appState !== 'VISUALIZER') return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, a, input, select, svg g')) return;
    setIsPanning(true);
    panOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panOriginRef.current) return;
    const dx = e.clientX - panOriginRef.current.x;
    const dy = e.clientY - panOriginRef.current.y;
    setPan({ x: panOriginRef.current.panX + dx, y: panOriginRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setIsPanning(false);
    panOriginRef.current = null;
  };

  const fixDiffLines = useMemo(() => {
    if (!errorHelp?.suggestedFix?.code) return [];
    return computeSimpleDiff(sourceCode, errorHelp.suggestedFix.code);
  }, [sourceCode, errorHelp]);

  const showFixBlock =
    Boolean(errorHelp?.suggestedFix) &&
    rejectedFixError !== (errorHelp?.originalError || errorMessage);

  return (
    <section
      aria-label="Animation View"
      className={`flex flex-col ca-surface overflow-hidden ${
        isFullscreen
          ? 'fixed inset-3 z-50 rounded-xl border shadow-2xl'
          : embedded
            ? 'h-full min-h-[260px]'
            : compactMode
              ? 'rounded-xl border min-h-[260px] h-full'
              : 'rounded-xl border min-h-[280px] h-full'
      }`}
    >
      {/* Calm, Student-Friendly Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b ca-surface-2">
        <div className="flex items-center gap-2 text-xs font-medium min-w-0">
          <span className="truncate">
            {appState === 'VISUALIZER' && frame ? (
              <>
                <span className="font-semibold">
                  Step {currentStepIndex + 1}
                  {totalSteps > 0 ? ` of ${totalSteps}` : ''}
                </span>
                <span aria-hidden="true" className="ca-text-muted mx-1.5">·</span>
                <span className="ca-text-muted">Line {frame.line}</span>
                <span aria-hidden="true" className="ca-text-muted mx-1.5">·</span>
                <span className={activeExecutionMode === 'simulated' ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}>
                  {activeExecutionMode === 'simulated' ? 'AI preview' : 'Live run'}
                </span>
              </>
            ) : appState === 'TRACING' ? (
              <span className="ca-text-muted">Preparing animation…</span>
            ) : appState === 'ERROR' ? (
              <span className="text-red-700 dark:text-red-300">Help with your code</span>
            ) : (
              <span className="ca-text-muted">Animation stage</span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] shrink-0">
          {appState === 'VISUALIZER' && (
            <>
              <span className="hidden xl:inline ca-text-muted mr-1.5">
                <span className="text-emerald-700 dark:text-emerald-400">Green = new</span>
                {' · '}
                <span className="text-amber-800 dark:text-amber-300">Yellow = changed</span>
              </span>

              <div className="flex items-center border border-[var(--ca-border-strong)] rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  title="Zoom out"
                  aria-label="Zoom out canvas"
                  className="p-1.5 hover:bg-slate-500/15 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 font-mono tabular-nums ca-text-muted">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  title="Zoom in"
                  aria-label="Zoom in canvas"
                  className="p-1.5 hover:bg-slate-500/15 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleFitToScreen}
                title="Fit to screen"
                aria-label="Fit visualization to screen"
                className="p-1.5 rounded-md border border-[var(--ca-border-strong)] hover:bg-slate-500/15 cursor-pointer"
              >
                <Scan className="w-3.5 h-3.5" />
              </button>

              {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                <button
                  type="button"
                  onClick={handleResetView}
                  title="Reset view"
                  aria-label="Reset canvas position"
                  className="p-1.5 rounded-md border border-[var(--ca-border-strong)] hover:bg-slate-500/15 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              aria-label={isFullscreen ? 'Exit full-screen animation' : 'Full-screen animation'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--ca-border-strong)] hover:bg-slate-500/15 cursor-pointer whitespace-nowrap"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Full'}</span>
            </button>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`flex-1 overflow-auto p-4 sm:p-5 ${
          appState === 'VISUALIZER' ? (isPanning ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
        }`}
      >
        {appState === 'TRACING' && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-4 py-10">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            <div>
              <p className="text-sm font-semibold">Getting your {languageLabel} animation ready…</p>
              <p className="text-xs ca-text-muted mt-1">
                Walking through each line so we can animate every step clearly.
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelTrace}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium ca-surface-2 hover:bg-slate-500/15 border border-[var(--ca-border-strong)] transition-colors cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5 text-red-500" />
              <span>Cancel</span>
            </button>
          </div>
        )}

        {appState === 'ERROR' && (
          <div className="space-y-3 max-w-2xl mx-auto py-1">
            <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4">
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-red-800 dark:text-red-200">
                  <span>{errorHelp?.categoryLabel || 'Could not run this code'}</span>
                  {errorHelp?.affectedLine && (
                    <>
                      <span aria-hidden="true" className="opacity-60">·</span>
                      <span className="tabular-nums">Line {errorHelp.affectedLine}</span>
                    </>
                  )}
                  {errorHelpLoading && (
                    <span className="inline-flex items-center gap-1 ca-text-muted font-normal">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Looking for a fix…
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono ca-surface border rounded-lg px-2.5 py-1.5 break-words">
                  {errorHelp?.originalError || errorMessage || 'Something went wrong while running your code.'}
                </p>
              </div>
            </div>

            {errorHelp && (
              <div className="rounded-xl border ca-surface-2 p-4 space-y-3 text-xs">
                <div>
                  <div className="ca-text-muted font-medium mb-0.5">What happened</div>
                  <p className="leading-relaxed text-sm">{errorHelp.simpleExplanation}</p>
                </div>
                <div>
                  <div className="ca-text-muted font-medium mb-0.5">How to fix it</div>
                  <p className="text-emerald-800 dark:text-emerald-200 leading-relaxed text-sm">
                    {errorHelp.possibleSolution}
                  </p>
                </div>

                {errorHelp.technicalDetail && (
                  <details className="pt-2 border-t border-[var(--ca-border)] text-[11px] ca-text-muted">
                    <summary className="cursor-pointer select-none">More details</summary>
                    <pre className="mt-1.5 rounded-lg ca-surface border p-2 font-mono text-[11px] whitespace-pre-wrap break-all">
                      {errorHelp.technicalDetail}
                    </pre>
                  </details>
                )}

                {showFixBlock && errorHelp.suggestedFix && (
                  <div className="pt-2 border-t border-[var(--ca-border)] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-medium">
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Suggested fix</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowFixDiff((v) => !v)}
                        className="ca-text-muted hover:underline cursor-pointer"
                      >
                        {showFixDiff ? 'Hide changes' : 'Preview changes'}
                      </button>
                    </div>
                    <p className="ca-text-muted">{errorHelp.suggestedFix.summary}</p>

                    {showFixDiff && (
                      <pre className="max-h-40 overflow-auto rounded-lg ca-surface border p-2 font-mono text-[11px] leading-5 m-0">
                        {fixDiffLines.map((line, idx) => (
                          <div
                            key={idx}
                            className={
                              line.kind === 'del'
                                ? 'bg-red-500/15 text-red-800 dark:text-red-200 px-1'
                                : line.kind === 'add'
                                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 px-1'
                                  : 'ca-text-muted px-1'
                            }
                          >
                            {line.kind === 'del' ? '- ' : line.kind === 'add' ? '+ ' : '  '}
                            {line.text}
                          </div>
                        ))}
                      </pre>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onApplySuggestedFix(errorHelp.suggestedFix!.code)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Apply Fix</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectedFixError(errorHelp.originalError || errorMessage || 'dismissed')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium ca-surface border border-[var(--ca-border-strong)] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetryVisualize}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors cursor-pointer"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={onBackToEditor}
                className="px-4 py-2 rounded-lg text-xs font-medium ca-surface-2 hover:bg-slate-500/15 border border-[var(--ca-border-strong)] transition-colors cursor-pointer"
              >
                Back to Code
              </button>
              {onAskTutorAboutError && (
                <button
                  type="button"
                  onClick={() =>
                    onAskTutorAboutError(
                      `My program stopped with this error: "${errorHelp?.originalError || errorMessage || 'Unknown error'}". Why did this happen and how do I fix it?`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-indigo-700 dark:text-indigo-200 bg-indigo-500/12 hover:bg-indigo-500/20 border border-indigo-500/40 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ask AI Tutor</span>
                </button>
              )}
            </div>
          </div>
        )}

        {appState === 'EDITOR' && (
          <div className="h-full flex flex-col justify-between gap-6">
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                <Sparkles className="w-4 h-4" />
                <span>Works with any code in 54 languages</span>
              </div>
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-balance">
                See any program run, one simple step at a time
              </h2>
              <p className="text-sm ca-text-muted leading-relaxed max-w-lg">
                Write, paste, or upload any code on the left — Python, Java, C, C++, JavaScript, Go, SQL,
                or any other supported language. Click{' '}
                <strong className="text-[var(--ca-text)] font-semibold">Visualize</strong> and we will
                animate your exact code in plain English.
              </p>
            </div>

            <div className="pt-4 border-t border-[var(--ca-border)]">
              <p className="text-xs font-medium ca-text-muted mb-2.5">
                Want to try one right away? Pick a starter example:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {STARTER_EXAMPLES.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => onSelectExample(ex)}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border ca-surface-2 hover:border-indigo-500/60 hover:bg-indigo-500/8 text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-medium truncate">{ex.label}</span>
                    <Play className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {appState === 'VISUALIZER' && frame && (
          <CanvasErrorBoundary onBackToEditor={onBackToEditor} onRetry={onRetryVisualize}>
            <div
              ref={contentRef}
              className="space-y-4 origin-top-left"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              {traceWarning && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Stopped early: {traceWarning}</span>
                </div>
              )}

              {/* Student-Friendly Live Story Banner */}
              <div
                className="rounded-xl border ca-surface-2 px-4 py-3 space-y-1.5"
                data-testid="student-step-banner"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    What is happening right now
                  </span>
                  {activeSourceLine && (
                    <code className="text-[11px] font-mono ca-text-muted truncate max-w-full sm:max-w-[60%]">
                      Line {frame.line}: {activeSourceLine}
                    </code>
                  )}
                </div>
                <p className="text-sm sm:text-[15px] font-medium leading-relaxed">
                  {stepSummary}
                </p>
              </div>

              {/* Universal Live Action Stage (works for any language) */}
              <GenericOperationStage
                sourceCode={sourceCode}
                frame={frame}
                prevFrame={prevFrame}
              />

              {/* Multi-structure filter when 2+ lists/trees/tables exist */}
              {structures.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-[var(--ca-border)] text-xs">
                  <span className="ca-text-muted mr-1">Show:</span>
                  <button
                    type="button"
                    onClick={() => setFocusedStructureId(null)}
                    className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-colors ${
                      activeFocusId === null
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-800 dark:text-indigo-200'
                        : 'border-[var(--ca-border-strong)] ca-surface-2 hover:bg-slate-500/10'
                    }`}
                  >
                    Everything ({structures.length})
                  </button>
                  {structures.map((s) => (
                    <button
                      key={s.objectId}
                      type="button"
                      onClick={() =>
                        setFocusedStructureId((cur) => (cur === s.objectId ? null : s.objectId))
                      }
                      className={`px-2.5 py-1 rounded-md border font-mono cursor-pointer transition-colors ${
                        activeFocusId === s.objectId
                          ? 'border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200'
                          : 'border-[var(--ca-border-strong)] ca-surface-2 hover:bg-slate-500/10'
                      }`}
                    >
                      {s.names[0]}
                    </button>
                  ))}
                </div>
              )}

              {/* Click-to-inspect friendly strip */}
              {inspected && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold font-mono text-sky-800 dark:text-sky-200">
                      {inspected.title}
                    </span>
                    <span aria-hidden="true" className="ca-text-muted">·</span>
                    <span className="font-mono font-semibold">{inspected.value}</span>
                    <span aria-hidden="true" className="ca-text-muted">·</span>
                    <span className="ca-text-muted">{inspected.status}</span>
                    {inspected.extra && (
                      <>
                        <span aria-hidden="true" className="ca-text-muted">·</span>
                        <span className="ca-text-muted">{inspected.extra}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspected(null)}
                    className="ca-text-muted hover:text-[var(--ca-text)] cursor-pointer whitespace-nowrap"
                  >
                    Close
                  </button>
                </div>
              )}

              {frame.scene && <SceneView scene={frame.scene} />}

              {/* Friendly "Your Values" cards */}
              {primitives.length > 0 && !activeFocusId && (
                <div>
                  <div className="text-xs font-semibold ca-text-muted mb-2">
                    Your Values
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {primitives.map((item) => {
                      const prevPrim = prevFrame?.workspace.primitives.find(
                        (p) => p.name === item.name
                      );
                      const showTransition =
                        item.status === 'changed' &&
                        prevPrim &&
                        prevPrim.display !== item.display;

                      return (
                        <button
                          type="button"
                          key={item.name}
                          onClick={() =>
                            setInspected({
                              title: item.name,
                              value: item.display,
                              status:
                                item.status === 'new'
                                  ? 'New value'
                                  : item.status === 'changed'
                                    ? `Changed${prevPrim ? ` from ${prevPrim.display}` : ''}`
                                    : 'Same as before',
                              extra: item.typeTag ? `Kind: ${item.typeTag}` : undefined,
                            })
                          }
                          className={`rounded-xl border px-3.5 py-2.5 min-w-[92px] text-center cursor-pointer transition-transform hover:scale-[1.02] ${
                            item.status === 'new'
                              ? 'border-emerald-500/70 bg-emerald-500/12 ca-anim-new'
                              : item.status === 'changed'
                                ? 'border-amber-500/75 bg-amber-500/12 ca-anim-chg'
                                : 'border-[var(--ca-border-strong)] ca-surface-2'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1.5 text-xs font-mono text-indigo-700 dark:text-indigo-300">
                            <span>{item.name}</span>
                            {item.status === 'new' && (
                              <span className="text-[10px] font-sans font-semibold text-emerald-700 dark:text-emerald-300">
                                new
                              </span>
                            )}
                            {item.status === 'changed' && (
                              <span className="text-[10px] font-sans font-semibold text-amber-800 dark:text-amber-300">
                                changed
                              </span>
                            )}
                          </div>
                          <div className="text-base font-semibold font-mono mt-0.5 tabular-nums flex items-center justify-center gap-1.5">
                            {showTransition && (
                              <>
                                <span className="text-xs ca-text-muted line-through">
                                  {prevPrim.display}
                                </span>
                                <span aria-hidden="true" className="text-amber-600 dark:text-amber-400 text-xs">
                                  →
                                </span>
                              </>
                            )}
                            <span>{item.display}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Collections / Lists / Trees / Graphs / Tables */}
              {visibleStructures.length > 0 && (
                <div className="space-y-3">
                  {visibleStructures.map((struct) => {
                    const isCollapsed = Boolean(collapsedIds[struct.objectId]);
                    return (
                      <div
                        key={struct.objectId}
                        className={`rounded-xl border ca-surface-2 p-3.5 overflow-x-auto ${
                          struct.status === 'new' ? 'ca-anim-new' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleCollapse(struct.objectId)}
                              aria-label={isCollapsed ? 'Show section' : 'Hide section'}
                              className="ca-text-muted hover:text-[var(--ca-text)] cursor-pointer"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                            <span className="font-mono font-semibold">{struct.names.join(', ')}</span>
                            <span aria-hidden="true" className="ca-text-muted">·</span>
                            <span className="ca-text-muted">{getFriendlyStructureSubtitle(struct)}</span>
                          </div>

                          {structures.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setFocusedStructureId((cur) =>
                                  cur === struct.objectId ? null : struct.objectId
                                )
                              }
                              className="text-xs text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                            >
                              {activeFocusId === struct.objectId ? 'Show everything' : 'Focus'}
                            </button>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="pt-1">
                            {struct.kind === 'array' && (
                              <ArrayRenderer
                                arr={struct}
                                isDark={isDark}
                                isSwapEvent={isSwapEvent}
                                onInspect={setInspected}
                              />
                            )}
                            {struct.kind === 'set' && <SetRenderer setObj={struct} onInspect={setInspected} />}
                            {struct.kind === 'hash-table' && (
                              <HashTableRenderer table={struct} onInspect={setInspected} />
                            )}
                            {struct.kind === 'tree' && (
                              <TreeRenderer tree={struct} isDark={isDark} onInspect={setInspected} />
                            )}
                            {struct.kind === 'linked-list' && (
                              <LinkedListRenderer list={struct} onInspect={setInspected} />
                            )}
                            {struct.kind === 'graph' && (
                              <GraphRenderer graph={struct} isDark={isDark} onInspect={setInspected} />
                            )}
                            {struct.kind === 'object' && <ObjectRenderer obj={struct} />}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Primary adaptive visual matching this program */}
              {primaryScene && !activeFocusId && (
                <UniversalSceneRenderer
                  scene={primaryScene}
                  effectiveTheme={effectiveTheme}
                  onInspect={setInspected}
                />
              )}

              {/* Progressive disclosure for extra charts/timelines/diagrams */}
              {extraScene && !activeFocusId && (
                <div className="space-y-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowExtraVisuals((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                  >
                    {showExtraVisuals ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {showExtraVisuals
                        ? 'Hide extra visuals'
                        : `More visuals (${extraScene.panels.length})`}
                    </span>
                  </button>
                  {showExtraVisuals && (
                    <UniversalSceneRenderer
                      scene={extraScene}
                      effectiveTheme={effectiveTheme}
                      onInspect={setInspected}
                    />
                  )}
                </div>
              )}

              {animationContract && animationContract.transition.orphanedObjectIds.length > 0 && (
                <div className="text-xs ca-text-muted">
                  Cleared on this step: {animationContract.transition.orphanedObjectIds.length} item
                  {animationContract.transition.orphanedObjectIds.length === 1 ? '' : 's'}
                </div>
              )}

              {!frame.scene && primitives.length === 0 && structures.length === 0 && !frame.print && !primaryScene && (
                <div className="h-28 flex items-center justify-center text-center">
                  <p className="text-sm ca-text-muted">
                    Use Next Step to watch values change as your code runs.
                  </p>
                </div>
              )}
            </div>
          </CanvasErrorBoundary>
        )}
      </div>
    </section>
  );
}
