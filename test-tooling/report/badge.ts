/**
 * The README's badges, shields-style SVGs: merge readiness and regression health, and how the
 * critical flows did. Only a complete run on main updates them.
 */
import type { CriticalSummary } from './critical';
import { COLORS, escapeHtml } from './html';
import { formatRate, type Verdict } from './verdict';

/** Rough width of a character of 11px Verdana, as shields.io sizes its badges. */
const CHAR_WIDTH = 6.6;

/** Only a complete run updates the badge, so an INCOMPLETE verdict is a caller's mistake. */
export function renderBadge(verdict: Verdict): string {
  if (verdict.kind === 'INCOMPLETE') throw new Error('renderBadge: an INCOMPLETE run never updates the badge');
  const ready = verdict.kind === 'READY';
  return shield('regression', `${ready ? 'ready' : 'blocked'} · ${formatRate(verdict.health)} health`, ready ? COLORS.go : COLORS.noGo);
}

/**
 * The critical-flows badge: flows passing out of all of them, green only when every one passed. A
 * flow failing, excused by a known bug, not run or not tested keeps it red: each is a business risk
 * this run didn't clear.
 */
export function renderCriticalBadge(critical: CriticalSummary): string {
  const all = critical.passing === critical.flows.length;
  return shield('critical flows', `${critical.passing}/${critical.flows.length} passing`, all ? COLORS.go : COLORS.noGo);
}

function shield(label: string, message: string, color: string): string {
  const name = escapeHtml(label);
  const left = Math.round(label.length * CHAR_WIDTH + 12);
  const right = Math.round(message.length * CHAR_WIDTH + 12);
  const width = left + right;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${name}: ${escapeHtml(message)}">
<title>${name}: ${escapeHtml(message)}</title>
<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)"><rect width="${left}" height="20" fill="#555"/><rect x="${left}" width="${right}" height="20" fill="${color}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${left / 2}" y="14">${name}</text><text x="${left + right / 2}" y="14">${escapeHtml(message)}</text></g>
</svg>
`;
}
