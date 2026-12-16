import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineChart } from './charts';

test('Charts - A line chart of fractions shows percents, as before', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15']);

  assert.match(svg, />100%</);
  assert.match(svg, /<title>Scenarios 2026-12-15: 46%<\/title>/);
  assert.match(svg, /aria-label="Coverage over time"/);
});

test('Charts - Each line chart series is a group named for its checkbox', () => {
  const svg = lineChart([{ label: 'Screens', points: [0.4, 0.5] }, { label: 'Scenarios', points: [0.4, 0.46] }], ['a', 'b']);

  assert.match(svg, /<g data-series="screens">/);
  assert.match(svg, /<g data-series="scenarios">/);
});

test('Charts - A toggled chart drops its end names and legend: the page names the lines with checkboxes', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15'], { toggled: true });

  assert.match(svg, /<g data-series="scenarios">/);
  assert.doesNotMatch(svg, /<text[^>]*>Scenarios<\/text>/, 'an end name would stay when its line is hidden');
  assert.doesNotMatch(svg, /class="legend"/);
  assert.doesNotMatch(svg, /stroke-dasharray|text-anchor="start"/, 'no count line, no right-hand axis');
});

test('Charts - A count chart scales from 0 to the next ten above its largest value, labels counts, and takes each series\' key and colour', () => {
  const svg = lineChart([
    { label: 'Scenarios', key: 'count-scenarios', color: 'var(--s3)', points: [145, 160] },
    { label: 'Tests', key: 'count-tests', color: 'var(--ink)', points: [null, 219] },
  ], ['2026-12-08', '2026-12-15'], { counts: true, toggled: true });

  for (const tick of ['0', '110', '220']) assert.match(svg, new RegExp(`text-anchor="end"[^>]*>${tick}</text>`), tick);
  assert.doesNotMatch(svg, />\d+%<\/text>/, 'no percent axis');
  assert.match(svg, /<g data-series="count-scenarios"><path[^>]*style="stroke:var\(--s3\)"/);
  assert.match(svg, /<title>Tests 2026-12-15: 219<\/title>/);
  assert.match(svg, /<title>Scenarios 2026-12-08: 145<\/title>/);
});

test('Charts - A count chart with no values still draws an axis to 10', () => {
  const svg = lineChart([{ label: 'Tests', points: [null, null] }], ['a', 'b'], { counts: true });

  assert.match(svg, /text-anchor="end"[^>]*>10<\/text>/);
});

test('Charts - A line chart takes its accessible name from the label option', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15'], { label: 'Coverage, last 7 days' });

  assert.match(svg, /aria-label="Coverage, last 7 days"/);
});
