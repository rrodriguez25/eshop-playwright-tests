/**
 * The Loop B triage page: every seeded-faults run Loop B triaged, newest first, with how its
 * triage scored against the key (loop/lib/score.mjs). Rebuilt by the Record triage score workflow
 * from history/triage-scores.jsonl. Rules: docs/reporting.md, docs/loop-system.md ("Loop B").
 */
import { isRecord } from '../json';
import { escapeHtml, renderLayout } from './html';

const e = escapeHtml;

export interface TriageScoreEntry {
  date: string;
  triagedRun: string;
  runUrl: string;
  kindsRight: number;
  exact: number;
  showed: number;
  pr: string | null;
}

function toEntry(value: unknown): TriageScoreEntry | null {
  if (!isRecord(value)) return null;
  const { date, triagedRun, runUrl, kindsRight, exact, showed, pr } = value;
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  if (typeof date !== 'string' || typeof triagedRun !== 'string' || typeof runUrl !== 'string'
    || !count(kindsRight) || !count(exact) || !count(showed) || (pr !== null && typeof pr !== 'string')) return null;
  return { date, triagedRun, runUrl, kindsRight, exact, showed, pr };
}

/** history/triage-scores.jsonl's entries, oldest first; a line that isn't one is skipped. */
export function parseTriageScores(text: string): TriageScoreEntry[] {
  return text.split(/\r?\n/).flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const entry = toEntry(JSON.parse(line));
      return entry ? [entry] : [];
    } catch {
      return [];
    }
  });
}

function row(entry: TriageScoreEntry): string {
  // Only an https link becomes a link: the value is stored data, and another scheme (javascript:) would run.
  const pr = entry.pr?.startsWith('https://') ?`<a href="${e(entry.pr)}">pull request</a>` : '<span class="muted">no pull request</span>';
  return `<tr data-run="${e(entry.triagedRun)}"><td>${e(entry.date.slice(0, 10))}</td><td><a href="${e(entry.runUrl)}">run ${e(entry.triagedRun)}</a></td>`
    + `<td class="num">${entry.kindsRight}/${entry.showed}</td><td class="num">${entry.exact}/${entry.showed}</td><td>${pr}</td></tr>`;
}

/** `entries` oldest first, as the history file keeps them; the table lists them newest first. */
export function renderTriagePage(entries: TriageScoreEntry[], links: { summary: string; coverage: string; regressions: string; bugs: string }): string {
  const intro = `<section class="card"><h1>Loop B triage</h1><p class="muted small">Each Regression run with seeded faults that Loop B triaged, newest first.
The triager works blind; the score compares its findings with the faults' answer key. Kinds: faults whose failed tests it filed under the right kind. Grouping: faults it held in exactly one finding. Each counts only the faults that made tests fail. A seeded run's pull request is closed as soon as it opens: it never merges.</p></section>`;
  const body = entries.length === 0
    ? `${intro}<section class="card"><p class="placeholder">No seeded run triaged yet</p></section>`
    : `${intro}<section class="card"><table><thead><tr><th>Date</th><th>Run</th><th class="num">Kinds</th><th class="num">Grouping</th><th>Fixes</th></tr></thead>
<tbody>${[...entries].reverse().map(row).join('\n')}</tbody></table></section>`;
  return renderLayout({
    title: 'Loop B triage',
    tabs: [
      { label: 'Run summary', href: links.summary },
      { label: 'Coverage Metrics', href: links.coverage },
      { label: 'Regression runs', href: links.regressions },
      { label: 'Loop B triage', href: './', current: true },
      { label: 'Bugs', href: links.bugs },
    ],
    body,
  });
}
