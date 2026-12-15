import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineChart } from './charts';

test('Charts - A line chart of fractions shows percents, as before', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15']);

  assert.match(svg, />100%</);
  assert.match(svg, /<title>Scenarios 2026-12-15: 46%<\/title>/);
  assert.match(svg, /aria-label="Coverage over time"/);
});

test('Charts - A line chart takes its accessible name from the label option', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15'], { label: 'Coverage, last 7 days' });

  assert.match(svg, /aria-label="Coverage, last 7 days"/);
});
