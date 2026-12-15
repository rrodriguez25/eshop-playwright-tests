import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineChart } from './charts';

test('Charts - A line chart of fractions shows percents, as before', () => {
  const svg = lineChart([{ label: 'Scenarios', points: [0.4, 0.46] }], ['2026-12-08', '2026-12-15']);

  assert.match(svg, />100%</);
  assert.match(svg, /<title>Scenarios 2026-12-15: 46%<\/title>/);
  assert.match(svg, /aria-label="Coverage over time"/);
});

test('Charts - A line chart with a max shows counts on the axis and in tooltips', () => {
  const svg = lineChart([{ label: 'Owed', points: [100, 160] }], ['2026-12-08', '2026-12-15'], { max: 160, format: String, label: 'Covered and owed' });

  assert.match(svg, />160</);
  assert.match(svg, />80</);
  assert.match(svg, /<title>Owed 2026-12-15: 160<\/title>/);
  assert.match(svg, /aria-label="Covered and owed"/);
});
