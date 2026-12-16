/**
 * Inline SVG charts for the report pages. Each mark carries a <title> for a hover tooltip, each
 * chart a legend or direct labels, and the numbers also appear as text on the page.
 */
import { chartColor, escapeHtml } from './html';
import type { SummaryHistoryEntry } from './history';
import { formatRate, GATE_THRESHOLD, type RunCounts } from './verdict';

/** Results donut: passed, failed, known bugs, skipped, with the pass rate in the middle. */
export function donutChart(counts: RunCounts, centre: string): string {
  const passed = counts.passed;
  const segments = [
    { label: 'Passed', value: passed, color: chartColor.pass },
    { label: 'Failed', value: counts.failed, color: chartColor.fail },
    { label: 'Known bug', value: counts.knownBugs, color: chartColor.knownBug },
    { label: 'Skipped', value: counts.skipped, color: chartColor.skipped },
  ];
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const r = 52;
  const circumference = 2 * Math.PI * r;
  const gap = total > 1 ? 2 : 0;
  let offset = 0;
  const arcs = segments.filter((s) => s.value > 0).map((s) => {
    const length = (s.value / total) * circumference;
    const arc = `<circle r="${r}" cx="70" cy="70" fill="none" style="stroke:${s.color}" stroke-width="18"
      stroke-dasharray="${Math.max(length - gap, 0.5)} ${circumference}" stroke-dashoffset="${-offset}"
      transform="rotate(-90 70 70)"><title>${s.label}: ${s.value}</title></circle>`;
    offset += length;
    return arc;
  }).join('');
  const empty = total === 0 ? `<circle r="${r}" cx="70" cy="70" fill="none" style="stroke:${chartColor.line}" stroke-width="18"/>` : '';
  const legend = segments.map((s) => `<span><i style="background:${s.color}"></i>${s.label} ${s.value}</span>`).join('');
  return `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
<svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="Results: ${segments.map((s) => `${s.label} ${s.value}`).join(', ')}">
${empty}${arcs}<text x="70" y="76" text-anchor="middle" font-size="20" font-weight="700" style="fill:${chartColor.ink}">${escapeHtml(centre)}</text></svg>
<div class="legend" style="flex-direction:column">${legend}</div></div>`;
}

/** Pass rate per run, oldest first; NO-GO runs in red; the 90% threshold as a dashed line. */
export function trendChart(entries: SummaryHistoryEntry[]): string {
  const width = 320;
  const height = 130;
  const top = 8;
  const bottom = 20;
  const plot = height - top - bottom;
  // The threshold's label sits in a gutter right of the bars, so the tallest bars never cover it.
  const gutter = 26;
  const plotWidth = width - gutter;
  const step = plotWidth / Math.max(entries.length, 1);
  const barWidth = Math.max(Math.min(step - 2, 18), 2);
  const y = (rate: number) => top + plot * (1 - rate);
  const bars = entries.map((entry, i) => {
    const barHeight = Math.max(plot * entry.passRate, 2);
    const x = i * step + (step - barWidth) / 2;
    const color = entry.verdict === 'GO' ? chartColor.series[0] : chartColor.fail;
    return `<rect x="${x.toFixed(1)}" y="${(top + plot - barHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="2" style="fill:${color}">
<title>${escapeHtml(entry.date.slice(0, 10))}: ${entry.verdict} ${formatRate(entry.passRate)} (${entry.counts.total} tests)</title></rect>`;
  }).join('');
  const threshold = y(GATE_THRESHOLD);
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Pass rate of the last ${entries.length} runs">
<line x1="0" x2="${plotWidth}" y1="${top + plot}" y2="${top + plot}" style="stroke:${chartColor.line}"/>
${bars}
<line x1="0" x2="${plotWidth}" y1="${threshold.toFixed(1)}" y2="${threshold.toFixed(1)}" style="stroke:${chartColor.inkSoft}" stroke-dasharray="4 3"/>
<text x="${width}" y="${(threshold + 3).toFixed(1)}" text-anchor="end" font-size="10" style="fill:${chartColor.inkSoft}">90%</text>
<text x="0" y="${height - 4}" font-size="10" style="fill:${chartColor.inkSoft}">${escapeHtml(entries[0]?.date.slice(0, 10) ?? '')}</text>
<text x="${plotWidth}" y="${height - 4}" text-anchor="end" font-size="10" style="fill:${chartColor.inkSoft}">${escapeHtml(entries.at(-1)?.date.slice(0, 10) ?? '')}</text>
</svg><div class="legend"><span><i style="background:${chartColor.series[0]}"></i>GO</span><span><i style="background:${chartColor.fail}"></i>NO-GO</span><span>dashed line: 90% threshold</span></div>`;
}

export interface ChartSeries {
  label: string;
  points: (number | null)[];
}

export interface LineChartOptions {
  /** The chart's accessible name. */
  label?: string;
  /**
   * A series of counts on its own right-hand axis, drawn dashed. With one, the chart leaves out its
   * end names and legend: the page names the lines with checkboxes instead.
   */
  count?: ChartSeries;
}

/** The colour of the count series: the ink colour, so it differs from the three series colours in both themes. */
export const COUNT_COLOR = chartColor.ink;

/** The `data-series` key of a series, which the page's checkboxes use to show or hide it. */
export const seriesKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The top of a count axis: the next ten at or above the largest count, at least 10. */
const countMax = (points: (number | null)[]) => Math.max(10, Math.ceil(Math.max(0, ...points.map((v) => v ?? 0)) / 10) * 10);

/**
 * Up to three series of fractions (0–1, null for a gap) over the same labels, named at their ends,
 * and optionally a count series on a right-hand axis. Each series is a `<g data-series>`.
 */
export function lineChart(series: ChartSeries[], labels: string[], options: LineChartOptions = {}): string {
  const width = 640;
  const height = 200;
  const left = 34;
  const right = 96;
  const top = 10;
  const bottom = 22;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const x = (i: number) => left + (labels.length <= 1 ? plotW / 2 : (plotW * i) / (labels.length - 1));
  const y = (v: number) => top + plotH * (1 - v);
  const grid = [0, 0.5, 1].map((v) => `<line x1="${left}" x2="${left + plotW}" y1="${y(v)}" y2="${y(v)}" style="stroke:${chartColor.line}"/>
<text x="${left - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" style="fill:${chartColor.inkSoft}">${v * 100}%</text>`).join('');
  const ends: { label: string; x: number; y: number }[] = [];
  const draw = (s: ChartSeries, color: string, scale: (v: number) => number, format: (v: number) => string, dashed: boolean) => {
    const points = s.points.map((v, i) => (v === null ? null : { x: x(i), y: scale(v), v, label: labels[i] ?? '' }));
    const path = points.reduce((d, p, i) => (p === null ? d : `${d}${i === 0 || points[i - 1] === null ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`), '');
    const dots = points.map((p) => (p === null ? '' : `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" style="fill:${color};stroke:${chartColor.surface}" stroke-width="2">
<title>${escapeHtml(s.label)} ${escapeHtml(p.label)}: ${escapeHtml(format(p.v))}</title></circle>`)).join('');
    const last = [...points].reverse().find((p) => p !== null);
    if (last) ends.push({ label: s.label, x: last.x + 8, y: last.y + 4 });
    return `<g data-series="${seriesKey(s.label)}"><path d="${path}" fill="none" style="stroke:${color}" stroke-width="2"${dashed ? ' stroke-dasharray="6 4"' : ''}/>${dots}</g>`;
  };
  const percentLines = series.slice(0, 3).map((s, index) =>
    draw(s, chartColor.series[index] ?? chartColor.inkSoft, y, (v) => `${Math.round(v * 100)}%`, false)).join('');
  let countLine = '';
  let countAxis = '';
  if (options.count) {
    const max = countMax(options.count.points);
    const yCount = (v: number) => top + plotH * (1 - v / max);
    countLine = draw(options.count, COUNT_COLOR, yCount, String, true);
    countAxis = [0, max / 2, max].map((v) => `<text x="${left + plotW + 6}" y="${yCount(v) + 4}" text-anchor="start" font-size="10" style="fill:${chartColor.inkSoft}">${v}</text>`).join('');
  }
  const lines = percentLines + countLine;
  // End labels at least a line apart, top to bottom, so close series stay readable.
  const LABEL_GAP = 13;
  ends.sort((a, b) => a.y - b.y).forEach((end, i, all) => {
    const above = all[i - 1];
    if (above && end.y - above.y < LABEL_GAP) end.y = above.y + LABEL_GAP;
  });
  const names = options.count ? countAxis : ends.map((end) => `<text x="${end.x.toFixed(1)}" y="${end.y.toFixed(1)}" font-size="11" style="fill:${chartColor.ink}">${escapeHtml(end.label)}</text>`).join('');
  const axis = `<text x="${left}" y="${height - 6}" font-size="10" style="fill:${chartColor.inkSoft}">${escapeHtml(labels[0] ?? '')}</text>
<text x="${left + plotW}" y="${height - 6}" text-anchor="end" font-size="10" style="fill:${chartColor.inkSoft}">${escapeHtml(labels.at(-1) ?? '')}</text>`;
  const legend = options.count ? '' : `<div class="legend">${series.slice(0, 3).map((s, i) => `<span><i style="background:${chartColor.series[i] ?? chartColor.inkSoft}"></i>${escapeHtml(s.label)}</span>`).join('')}</div>`;
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:760px" role="img" aria-label="${escapeHtml(options.label ?? 'Coverage over time')}">${grid}${lines}${names}${axis}</svg>${legend}`;
}
