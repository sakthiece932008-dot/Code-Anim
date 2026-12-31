import { memo } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Compass,
  Cpu,
  GitMerge,
  LayoutGrid,
  Table2,
  Workflow,
} from 'lucide-react';
import type {
  UniversalVisualScene,
  VisualAccent,
  VisualCardsPanel,
  VisualChartPanel,
  VisualDiagramPanel,
  VisualFlowPanel,
  VisualGrid2DPanel,
  VisualPanel,
  VisualSignalPanel,
  VisualTablePanel,
  VisualTimelinePanel,
} from '../lib/universalVisualEngine';

interface InspectedItem {
  title: string;
  value: string;
  status: string;
  extra?: string;
}

const ACCENT_STYLE: Record<
  VisualAccent,
  { stroke: string; darkFill: string; lightFill: string; text: string; softBg: string; border: string }
> = {
  indigo: {
    stroke: '#6366f1',
    darkFill: '#312e81',
    lightFill: '#e0e7ff',
    text: 'text-indigo-700 dark:text-indigo-300',
    softBg: 'bg-indigo-500/10 dark:bg-indigo-500/15',
    border: 'border-indigo-500/45 dark:border-indigo-400/60',
  },
  emerald: {
    stroke: '#10b981',
    darkFill: '#065f46',
    lightFill: '#d1fae5',
    text: 'text-emerald-700 dark:text-emerald-300',
    softBg: 'bg-emerald-500/10 dark:bg-emerald-500/15',
    border: 'border-emerald-500/45 dark:border-emerald-400/60',
  },
  amber: {
    stroke: '#f59e0b',
    darkFill: '#78350f',
    lightFill: '#fef3c7',
    text: 'text-amber-800 dark:text-amber-300',
    softBg: 'bg-amber-500/10 dark:bg-amber-500/15',
    border: 'border-amber-500/50 dark:border-amber-400/60',
  },
  sky: {
    stroke: '#0ea5e9',
    darkFill: '#0c4a6e',
    lightFill: '#e0f2fe',
    text: 'text-sky-700 dark:text-sky-300',
    softBg: 'bg-sky-500/10 dark:bg-sky-500/15',
    border: 'border-sky-500/45 dark:border-sky-400/60',
  },
  rose: {
    stroke: '#f43f5e',
    darkFill: '#881337',
    lightFill: '#ffe4e6',
    text: 'text-rose-700 dark:text-rose-300',
    softBg: 'bg-rose-500/10 dark:bg-rose-500/15',
    border: 'border-rose-500/45 dark:border-rose-400/60',
  },
  violet: {
    stroke: '#8b5cf6',
    darkFill: '#4c1d95',
    lightFill: '#ede9fe',
    text: 'text-violet-700 dark:text-violet-300',
    softBg: 'bg-violet-500/10 dark:bg-violet-500/15',
    border: 'border-violet-500/45 dark:border-violet-400/60',
  },
  slate: {
    stroke: '#64748b',
    darkFill: '#1e293b',
    lightFill: '#f1f5f9',
    text: 'ca-text-muted',
    softBg: 'bg-slate-500/10 dark:bg-slate-500/15',
    border: 'border-[var(--ca-border-strong)]',
  },
};

const TablePanelView = memo(function TablePanelView({
  panel,
  onInspect,
}: {
  panel: VisualTablePanel;
  onInspect?: (item: InspectedItem) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-[var(--ca-border)] text-[11px] ca-text-muted">
            <th className="py-1.5 px-2 font-medium w-8">Row</th>
            {panel.columns.map((col) => (
              <th
                key={col.key}
                className="py-1.5 px-2.5 font-semibold text-indigo-700 dark:text-indigo-300 whitespace-nowrap"
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {panel.rows.map((row, rIdx) => {
            const changedSet = new Set(row.changedKeys || []);
            return (
              <tr
                key={row.id}
                onClick={() =>
                  onInspect?.({
                    title: `${panel.title} · Row ${rIdx + 1}`,
                    value: panel.columns.map((c) => `${c.label}: ${row.cells[c.key] ?? ''}`).join(', '),
                    status:
                      row.status === 'new'
                        ? 'Added'
                        : row.status === 'changed'
                          ? 'Changed'
                          : 'Same',
                  })
                }
                className={`border-b border-[var(--ca-border)] cursor-pointer transition-colors hover:bg-slate-500/8 ${
                  row.status === 'new'
                    ? 'bg-emerald-500/10 ca-anim-new'
                    : row.status === 'changed'
                      ? 'bg-amber-500/10'
                      : ''
                }`}
              >
                <td className="py-1.5 px-2 ca-text-muted font-mono tabular-nums">{rIdx + 1}</td>
                {panel.columns.map((col) => {
                  const isCellChanged = changedSet.has(col.key);
                  return (
                    <td
                      key={col.key}
                      className={`py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap ${
                        isCellChanged
                          ? 'text-amber-900 dark:text-amber-200 font-semibold bg-amber-500/18 ca-anim-chg'
                          : row.status === 'new'
                            ? 'text-emerald-800 dark:text-emerald-200'
                            : ''
                      }`}
                    >
                      {row.cells[col.key] ?? ''}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

const ChartPanelView = memo(function ChartPanelView({
  panel,
  isDark,
  onInspect,
}: {
  panel: VisualChartPanel;
  isDark: boolean;
  onInspect?: (item: InspectedItem) => void;
}) {
  const allValues = panel.series.flatMap((s) => s.points.map((p) => p.value));
  const rawMin = Math.min(...allValues, 0);
  const rawMax = Math.max(...allValues, 1);
  const span = Math.max(1e-6, rawMax - rawMin);
  const padMin = rawMin - span * 0.08;
  const padMax = rawMax + span * 0.1;
  const ySpan = Math.max(1e-6, padMax - padMin);

  const width = 420;
  const height = 136;
  const padL = 44;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxStep = Math.max(
    1,
    ...panel.series.flatMap((s) => s.points.map((p) => p.step)),
    panel.activeStep
  );

  const xOf = (step: number) => padL + (step / maxStep) * plotW;
  const yOf = (val: number) => padT + (1 - (val - padMin) / ySpan) * plotH;
  const gridStroke = isDark ? '#334155' : '#cbd5e1';
  const labelFill = isDark ? '#94a3b8' : '#475569';
  const pointHalo = isDark ? '#f8fafc' : '#0f172a';

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {panel.series.map((s) => {
          const style = ACCENT_STYLE[s.accent];
          const delta = s.previousValue !== undefined ? s.currentValue - s.previousValue : 0;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() =>
                onInspect?.({
                  title: s.name,
                  value: String(Number(s.currentValue.toFixed(4))),
                  status:
                    delta > 0
                      ? `Went up by ${Number(delta.toFixed(4))}`
                      : delta < 0
                        ? `Went down by ${Number(Math.abs(delta).toFixed(4))}`
                        : 'Same as before',
                  extra: `${s.points.length} step${s.points.length === 1 ? '' : 's'} tracked`,
                })
              }
              className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
            >
              <span className={`font-medium ${style.text}`}>{s.name}:</span>
              <span className="font-mono font-semibold tabular-nums">
                {Number(s.currentValue.toFixed(3))}
              </span>
              {delta !== 0 && (
                <span
                  className={`text-[11px] font-medium ${
                    delta > 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  ({delta > 0 ? 'up ' : 'down '}
                  {Number(Math.abs(delta).toFixed(2))})
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto">
        <svg
          width="100%"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={panel.title}
          className="max-w-[560px] h-auto block"
        >
          {[0, 0.5, 1].map((frac) => {
            const y = padT + frac * plotH;
            const val = padMax - frac * ySpan;
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={gridStroke}
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <text
                  x={padL - 6}
                  y={y}
                  fill={labelFill}
                  fontSize={9}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="font-mono"
                >
                  {Math.abs(val) >= 100 ? Math.round(val) : Number(val.toFixed(1))}
                </text>
              </g>
            );
          })}

          {panel.chartType === 'bar' && panel.series.length === 1 ? (
            panel.series[0].points.map((pt, idx) => {
              const count = panel.series[0].points.length;
              const bw = Math.max(12, Math.min(34, plotW / count - 6));
              const cx = padL + ((idx + 0.5) / count) * plotW;
              const yZero = yOf(0);
              const yVal = yOf(pt.value);
              const top = Math.min(yZero, yVal);
              const barH = Math.max(2, Math.abs(yZero - yVal));
              const isLast = idx === count - 1;
              const color = ACCENT_STYLE[panel.series[0].accent].stroke;
              return (
                <g key={idx}>
                  <rect
                    x={cx - bw / 2}
                    y={top}
                    width={bw}
                    height={barH}
                    rx={3}
                    fill={color}
                    fillOpacity={isLast ? 0.95 : 0.45}
                    stroke={isLast ? pointHalo : 'none'}
                    strokeWidth={1.2}
                  />
                  <text x={cx} y={height - 6} fill={labelFill} fontSize={9} textAnchor="middle" className="font-mono">
                    {pt.label}
                  </text>
                </g>
              );
            })
          ) : (
            panel.series.map((s) => {
              const color = ACCENT_STYLE[s.accent].stroke;
              const pathD = s.points
                .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(pt.step).toFixed(1)} ${yOf(pt.value).toFixed(1)}`)
                .join(' ');
              const lastPt = s.points[s.points.length - 1];
              return (
                <g key={s.id}>
                  <path d={pathD} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
                  {s.points.map((pt, idx) => (
                    <circle
                      key={idx}
                      cx={xOf(pt.step)}
                      cy={yOf(pt.value)}
                      r={idx === s.points.length - 1 ? 4.2 : 2.3}
                      fill={idx === s.points.length - 1 ? (isDark ? '#f8fafc' : '#ffffff') : color}
                      stroke={color}
                      strokeWidth={1.6}
                    />
                  ))}
                  {lastPt && (
                    <text
                      x={Math.min(width - 6, xOf(lastPt.step) + 6)}
                      y={Math.max(12, yOf(lastPt.value) - 6)}
                      fill={color}
                      fontSize={9}
                      fontWeight={700}
                      className="font-mono"
                    >
                      {Number(lastPt.value.toFixed(2))}
                    </text>
                  )}
                </g>
              );
            })
          )}
        </svg>
      </div>
    </div>
  );
});

const TimelinePanelView = memo(function TimelinePanelView({
  panel,
  onInspect,
}: {
  panel: VisualTimelinePanel;
  onInspect?: (item: InspectedItem) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {panel.items.map((item, idx) => {
        const style = ACCENT_STYLE[item.accent];
        const isActive = item.status === 'active';
        const isUpcoming = item.status === 'upcoming';
        return (
          <button
            key={item.id}
            type="button"
            onClick={() =>
              onInspect?.({
                title: `${panel.title} · ${item.label}`,
                value:
                  item.stepStart === item.stepEnd
                    ? `Step ${item.stepStart + 1}`
                    : `Steps ${item.stepStart + 1}–${item.stepEnd + 1}`,
                status: isActive ? 'Happening now' : isUpcoming ? 'Coming up next' : 'Done',
              })
            }
            className={`px-3 py-1.5 rounded-lg border text-xs text-left transition-all cursor-pointer ${
              isActive
                ? `${style.border} ${style.softBg} ring-2 ring-indigo-500/35 ca-anim-chg`
                : isUpcoming
                  ? 'border-[var(--ca-border)] ca-surface opacity-55'
                  : 'border-[var(--ca-border-strong)] ca-surface-2'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] ca-text-muted tabular-nums">{idx + 1}.</span>
              <span className="font-semibold">{item.label}</span>
            </div>
            <div className="text-[11px] ca-text-muted tabular-nums mt-0.5">
              {item.sublabel ||
                (item.stepStart === item.stepEnd
                  ? `step ${item.stepStart + 1}`
                  : `steps ${item.stepStart + 1}–${item.stepEnd + 1}`)}
            </div>
          </button>
        );
      })}
    </div>
  );
});

const DiagramPanelView = memo(function DiagramPanelView({
  panel,
  isDark,
  onInspect,
}: {
  panel: VisualDiagramPanel;
  isDark: boolean;
  onInspect?: (item: InspectedItem) => void;
}) {
  const positions = new Map<string, { x: number; y: number }>();
  let width = 380;
  let height = 160;

  if (panel.layout === 'ring' && panel.nodes.length > 1) {
    const count = panel.nodes.length;
    const radius = Math.min(115, Math.max(58, count * 18));
    width = radius * 2 + 140;
    height = radius * 2 + 100;
    const cx = width / 2;
    const cy = height / 2;
    panel.nodes.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / count - Math.PI / 2;
      positions.set(n.id, { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
    });
  } else if (panel.layout === 'flow') {
    const stepX = 128;
    width = Math.max(240, panel.nodes.length * stepX + 32);
    height = 112;
    panel.nodes.forEach((n, idx) => {
      positions.set(n.id, { x: 74 + idx * stepX, y: height / 2 });
    });
  } else {
    const byLayer = new Map<number, typeof panel.nodes>();
    panel.nodes.forEach((n, idx) => {
      const layer = n.layer ?? idx % 3;
      const list = byLayer.get(layer) || [];
      list.push(n);
      byLayer.set(layer, list);
    });
    const layers = [...byLayer.keys()].sort((a, b) => a - b);
    const maxPerLayer = Math.max(1, ...[...byLayer.values()].map((l) => l.length));
    const colGap = 152;
    const rowGap = 62;
    width = Math.max(280, layers.length * colGap + 40);
    height = Math.max(116, maxPerLayer * rowGap + 36);
    layers.forEach((layerKey, colIdx) => {
      const colNodes = byLayer.get(layerKey) || [];
      const colH = (colNodes.length - 1) * rowGap;
      const startY = (height - colH) / 2;
      colNodes.forEach((n, rowIdx) => {
        positions.set(n.id, { x: 82 + colIdx * colGap, y: startY + rowIdx * rowGap });
      });
    });
  }

  const markerId = `u-arrow-${panel.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const defaultNodeFill = isDark ? '#1e293b' : '#f8fafc';
  const textFill = isDark ? '#f8fafc' : '#0f172a';
  const subTextFill = isDark ? '#94a3b8' : '#475569';
  const edgeFill = isDark ? '#64748b' : '#94a3b8';

  return (
    <div className="overflow-x-auto py-1">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={panel.title}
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
            <path d="M 0 1 L 10 5 L 0 9 z" fill={edgeFill} />
          </marker>
        </defs>

        {panel.edges.map((edge, idx) => {
          const from = positions.get(edge.from);
          const to = positions.get(edge.to);
          if (!from || !to) return null;
          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          return (
            <g key={`${edge.from}-${edge.to}-${idx}`}>
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={edge.active ? '#10b981' : edgeFill}
                strokeWidth={edge.active ? 2.4 : 1.5}
                markerEnd={edge.directed !== false ? `url(#${markerId})` : undefined}
              />
              {edge.label && (
                <text x={midX} y={midY - 6} fill={subTextFill} fontSize={9.5} textAnchor="middle">
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}

        {panel.nodes.map((node) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const style = ACCENT_STYLE[node.accent || 'indigo'];
          const isActive =
            node.status === 'active' || node.status === 'new' || node.status === 'changed';
          const fill = isActive ? (isDark ? style.darkFill : style.lightFill) : defaultNodeFill;
          const shortLabel = node.label.length > 14 ? `${node.label.slice(0, 12)}…` : node.label;

          return (
            <g
              key={node.id}
              onClick={() =>
                onInspect?.({
                  title: node.label,
                  value: node.sublabel || node.shape,
                  status: isActive ? 'Active right now' : 'Connected',
                })
              }
              className="cursor-pointer"
            >
              {node.shape === 'circle' ? (
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={24}
                  fill={fill}
                  stroke={style.stroke}
                  strokeWidth={isActive ? 2.6 : 1.8}
                />
              ) : node.shape === 'diamond' ? (
                <polygon
                  points={`${pos.x},${pos.y - 24} ${pos.x + 36},${pos.y} ${pos.x},${pos.y + 24} ${pos.x - 36},${pos.y}`}
                  fill={fill}
                  stroke={style.stroke}
                  strokeWidth={isActive ? 2.5 : 1.8}
                />
              ) : (
                <rect
                  x={pos.x - 48}
                  y={pos.y - 19}
                  width={96}
                  height={38}
                  rx={node.shape === 'pill' ? 19 : 8}
                  fill={fill}
                  stroke={style.stroke}
                  strokeWidth={isActive ? 2.5 : 1.8}
                />
              )}
              <text
                x={pos.x}
                y={node.sublabel ? pos.y - 4 : pos.y}
                fill={textFill}
                fontSize={10.5}
                fontWeight={600}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {shortLabel}
              </text>
              {node.sublabel && (
                <text
                  x={pos.x}
                  y={pos.y + 10}
                  fill={subTextFill}
                  fontSize={8.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {node.sublabel.slice(0, 14)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
});

const SignalPanelView = memo(function SignalPanelView({
  panel,
  isDark,
}: {
  panel: VisualSignalPanel;
  isDark: boolean;
}) {
  return (
    <div className="space-y-2.5">
      {panel.tracks.map((track) => {
        const color = ACCENT_STYLE[track.accent].stroke;
        const n = Math.max(1, track.samples.length);
        const stepW = Math.max(14, Math.min(28, 320 / n));
        const svgW = n * stepW + 8;
        const svgH = 28;
        let d = '';
        track.samples.forEach((s, idx) => {
          const x0 = 4 + idx * stepW;
          const x1 = x0 + stepW;
          const y = s.bit === 1 ? 5 : 22;
          if (idx === 0) {
            d = `M ${x0} ${y} L ${x1} ${y}`;
          } else {
            d += ` L ${x0} ${y} L ${x1} ${y}`;
          }
        });
        return (
          <div key={track.id} className="flex items-center gap-3 text-xs">
            <span className="w-24 truncate text-right shrink-0 font-medium">{track.name}</span>
            <span
              className={`text-[11px] font-semibold w-14 shrink-0 ${
                track.currentBit === 1
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'ca-text-muted'
              }`}
            >
              {track.currentBit === 1 ? 'On (1)' : 'Off (0)'}
            </span>
            <div className="overflow-x-auto flex-1">
              <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} className="block">
                <line
                  x1={4}
                  y1={22}
                  x2={svgW - 4}
                  y2={22}
                  stroke={isDark ? '#334155' : '#cbd5e1'}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
                <path d={d} fill="none" stroke={color} strokeWidth={2.2} />
              </svg>
            </div>
          </div>
        );
      })}
    </div>
  );
});

const Grid2DPanelView = memo(function Grid2DPanelView({
  panel,
  isDark,
  onInspect,
}: {
  panel: VisualGrid2DPanel;
  isDark: boolean;
  onInspect?: (item: InspectedItem) => void;
}) {
  const width = 360;
  const height = 190;
  const pad = 28;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;
  const xSpan = Math.max(1, panel.maxX - panel.minX);
  const ySpan = Math.max(1, panel.maxY - panel.minY);
  const px = (x: number) => pad + ((x - panel.minX) / xSpan) * plotW;
  const py = (y: number) => height - pad - ((y - panel.minY) / ySpan) * plotH;
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisFill = isDark ? '#64748b' : '#475569';
  const labelFill = isDark ? '#f8fafc' : '#0f172a';

  return (
    <div className="overflow-x-auto">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={panel.title}
        className="block mx-auto rounded-lg ca-surface-2 border"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={pad + f * plotW} y1={pad} x2={pad + f * plotW} y2={height - pad} stroke={gridStroke} strokeWidth={1} />
            <line x1={pad} y1={pad + f * plotH} x2={width - pad} y2={pad + f * plotH} stroke={gridStroke} strokeWidth={1} />
          </g>
        ))}

        <text x={pad} y={height - 8} fill={axisFill} fontSize={9} className="font-mono">
          ({panel.minX},{panel.minY})
        </text>
        <text x={width - pad} y={height - 8} fill={axisFill} fontSize={9} textAnchor="end" className="font-mono">
          x={panel.maxX}
        </text>
        <text x={pad} y={16} fill={axisFill} fontSize={9} className="font-mono">
          y={panel.maxY}
        </text>

        {panel.entities.map((ent) => {
          const color = ACCENT_STYLE[ent.accent].stroke;
          const trailPath =
            ent.trail && ent.trail.length > 1
              ? ent.trail.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${px(pt.x).toFixed(1)} ${py(pt.y).toFixed(1)}`).join(' ')
              : null;
          const cx = px(ent.x);
          const cy = py(ent.y);
          return (
            <g
              key={ent.id}
              onClick={() =>
                onInspect?.({
                  title: ent.label,
                  value: `(${ent.x}, ${ent.y})`,
                  status: `${ent.trail?.length || 1} position${(ent.trail?.length || 1) === 1 ? '' : 's'} shown`,
                  extra: ent.meta,
                })
              }
              className="cursor-pointer"
            >
              {trailPath && <path d={trailPath} fill="none" stroke={color} strokeWidth={1.8} strokeDasharray="4 3" opacity={0.75} />}
              <circle cx={cx} cy={cy} r={7.5} fill={color} stroke={isDark ? '#f8fafc' : '#ffffff'} strokeWidth={1.8} />
              <text x={cx} y={cy - 12} fill={labelFill} fontSize={10} fontWeight={600} textAnchor="middle" className="font-mono">
                {ent.label} ({Number(ent.x.toFixed(1))},{Number(ent.y.toFixed(1))})
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
});

const CardsPanelView = memo(function CardsPanelView({ panel }: { panel: VisualCardsPanel }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {panel.cards.map((card) => {
        const style = ACCENT_STYLE[card.accent];
        return (
          <div key={card.id} className={`rounded-lg border p-3 ${style.border} ${style.softBg}`}>
            <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
              <span className="font-semibold">{card.title}</span>
              {card.badge && <span className={`text-[11px] font-medium ${style.text}`}>{card.badge}</span>}
            </div>
            <div className="space-y-1 text-xs">
              {card.fields.map((f, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2">
                  <span className="ca-text-muted">{f.label}</span>
                  <span className={`font-mono ${f.changed ? 'text-amber-800 dark:text-amber-200 font-semibold' : ''}`}>
                    {f.previousValue && f.changed ? `${f.previousValue} → ` : ''}
                    {f.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
});

const FlowPanelView = memo(function FlowPanelView({ panel }: { panel: VisualFlowPanel }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {panel.stages.map((stage, idx) => {
        const style = ACCENT_STYLE[stage.accent];
        return (
          <div key={stage.id} className="flex items-center gap-2">
            {idx > 0 && <ArrowRight className="w-3.5 h-3.5 ca-text-muted shrink-0" />}
            <div
              className={`rounded-lg border px-3 py-2 min-w-[120px] ${
                stage.active ? `${style.border} ${style.softBg} ca-anim-chg` : 'ca-surface-2'
              }`}
            >
              <div className={`text-[11px] font-semibold ${style.text}`}>{stage.label}</div>
              <div className="text-xs mt-0.5">{stage.detail}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
});

function getPanelIcon(kind: VisualPanel['kind']) {
  switch (kind) {
    case 'table':
      return <Table2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
    case 'chart':
      return <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
    case 'timeline':
      return <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    case 'diagram':
      return <GitMerge className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
    case 'signal':
      return <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
    case 'grid2d':
      return <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
    case 'cards':
      return <LayoutGrid className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
    case 'flow':
      return <Workflow className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
  }
}

export const UniversalSceneRenderer = memo(function UniversalSceneRenderer({
  scene,
  effectiveTheme = 'dark',
  onInspect,
}: {
  scene: UniversalVisualScene;
  effectiveTheme?: 'dark' | 'light';
  onInspect?: (item: InspectedItem) => void;
}) {
  if (!scene || scene.panels.length === 0) return null;
  const isDark = effectiveTheme === 'dark';

  return (
    <div className="space-y-3" data-testid="universal-scene-renderer">
      {scene.domainLabel && (
        <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-300">
          <span>Visual view: {scene.domainLabel}</span>
          {scene.source === 'ai-assisted' && (
            <span className="ca-text-muted font-normal">· suggested view</span>
          )}
        </div>
      )}

      {scene.panels.map((panel) => (
        <div
          key={panel.id}
          className="rounded-xl border ca-surface-2 p-3.5 space-y-2.5"
          data-panel-kind={panel.kind}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              {getPanelIcon(panel.kind)}
              <span>{panel.title}</span>
            </div>
            {panel.subtitle && <span className="text-[11px] ca-text-muted">{panel.subtitle}</span>}
          </div>

          {panel.kind === 'table' && <TablePanelView panel={panel} onInspect={onInspect} />}
          {panel.kind === 'chart' && <ChartPanelView panel={panel} isDark={isDark} onInspect={onInspect} />}
          {panel.kind === 'timeline' && <TimelinePanelView panel={panel} onInspect={onInspect} />}
          {panel.kind === 'diagram' && <DiagramPanelView panel={panel} isDark={isDark} onInspect={onInspect} />}
          {panel.kind === 'signal' && <SignalPanelView panel={panel} isDark={isDark} />}
          {panel.kind === 'grid2d' && <Grid2DPanelView panel={panel} isDark={isDark} onInspect={onInspect} />}
          {panel.kind === 'cards' && <CardsPanelView panel={panel} />}
          {panel.kind === 'flow' && <FlowPanelView panel={panel} />}
        </div>
      ))}
    </div>
  );
});
