/** The README's regression badge, a shields-style SVG: merge readiness and regression health. */
import { COLORS, escapeHtml } from './html';
import { formatRate, type Verdict } from './verdict';

const LABEL = 'regression';
/** Rough width of a character of 11px Verdana, as shields.io sizes its badges. */
const CHAR_WIDTH = 6.6;

/** Only a complete run updates the badge, so an INCOMPLETE verdict is a caller's mistake. */
export function renderBadge(verdict: Verdict): string {
  if (verdict.kind === 'INCOMPLETE') throw new Error('renderBadge: an INCOMPLETE run never updates the badge');
  const ready = verdict.kind === 'READY';
  const message = `${ready ? 'ready' : 'blocked'} · ${formatRate(verdict.health)} health`;
  const color = ready ? COLORS.go : COLORS.noGo;
  const left = Math.round(LABEL.length * CHAR_WIDTH + 12);
  const right = Math.round(message.length * CHAR_WIDTH + 12);
  const width = left + right;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${LABEL}: ${escapeHtml(message)}">
<title>${LABEL}: ${escapeHtml(message)}</title>
<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)"><rect width="${left}" height="20" fill="#555"/><rect x="${left}" width="${right}" height="20" fill="${color}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${left / 2}" y="14">${LABEL}</text><text x="${left + right / 2}" y="14">${escapeHtml(message)}</text></g>
</svg>
`;
}
