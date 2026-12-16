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

test('Charts - A count series gets its own right-hand axis, dashed, and the chart drops its end names and legend', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15'], { count: { label: 'Tests', points: [210, 219] } });

  assert.match(svg, /<g data-series="tests">[\s\S]*stroke-dasharray/);
  assert.match(svg, /<title>Tests 2026-12-15: 219<\/title>/);
  assert.match(svg, /text-anchor="start"[^>]*>220<\/text>/, 'the right axis tops out at the next ten');
  assert.match(svg, />110<\/text>/);
  assert.doesNotMatch(svg, /<text[^>]*>Scenarios<\/text>/, 'no end name: the checkboxes name the lines');
  assert.doesNotMatch(svg, /class="legend"/);
});

test('Charts - A line chart takes its accessible name from the label option', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15'], { label: 'Coverage, last 7 days' });

  assert.match(svg, /aria-label="Coverage, last 7 days"/);
});
