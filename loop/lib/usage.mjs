// Reads Claude's usage from a headless `claude -p "/usage" --output-format json` result, for the
// quota check before each Write batch (docs/loop-system.md, "Claude's usage limit").
//
//   node usage.mjs parse <result.json>
//     Prints one tab-separated line per window it can read clearly: the window (5-hour or
//     weekly), the percentage used (0-100) and the reset time as Claude words it (or "-").
//     The /usage text isn't a documented format, so anything else prints nothing: the run then
//     goes on without the check rather than stopping on a misread. Always exits 0.
import { readFileSync } from 'node:fs';

const WINDOWS = [
  ['5-hour', /^Current session:/],
  ['weekly', /^Current week\b/],
];

const [command, file] = process.argv.slice(2);
if (command !== 'parse') {
  console.error('usage: usage.mjs parse <result.json>');
  process.exit(2);
}

let text = '';
try {
  const result = JSON.parse(readFileSync(file, 'utf8')).result;
  if (typeof result === 'string') text = result;
} catch {
  // Not a result: nothing to read.
}

const lines = text.split(/\r?\n/).map((line) => line.trim());
for (const [window, start] of WINDOWS) {
  const line = lines.find((l) => start.test(l));
  const pct = line?.match(/(\d{1,3})% used/);
  if (!pct || Number(pct[1]) > 100) continue;
  const resets = line.match(/resets (.+)$/)?.[1].trim() || '-';
  console.log([window, pct[1], resets].join('\t'));
}
