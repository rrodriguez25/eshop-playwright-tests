// Says what a regenerated inventory changed, for a Mine run's prompt and pull request
// (docs/loop-system.md, "Mine").
//
//   node inventory.mjs diff <kind> <old.json> <new.json>
//     <kind> is "screen" or "endpoint". Compares two inventory files ({ items: [{ id, module }] })
//     and prints one Markdown line per item added, removed or moved to another module; nothing
//     when they hold the same items. A missing <old.json> counts as empty.
import { existsSync, readFileSync } from 'node:fs';

const [command, kind, oldFile, newFile] = process.argv.slice(2);

function items(file) {
  if (!existsSync(file)) return new Map();
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed.items)) throw new Error(`${file} isn't an inventory file`);
  return new Map(parsed.items.map((i) => [i.id, i.module]));
}

if (command === 'diff' && (kind === 'screen' || kind === 'endpoint')) {
  const before = items(oldFile);
  const after = items(newFile);
  const lines = [];
  for (const [id, module] of after) {
    if (!before.has(id)) lines.push(`- New ${kind} \`${id}\` (${module})`);
    else if (before.get(id) !== module) lines.push(`- ${kind} \`${id}\` moved from ${before.get(id)} to ${module}`);
  }
  for (const [id, module] of before) {
    if (!after.has(id)) lines.push(`- Removed ${kind} \`${id}\` (was ${module})`);
  }
  if (lines.length) console.log(lines.join('\n'));
} else {
  console.error('usage: inventory.mjs diff screen|endpoint <old.json> <new.json>');
  process.exit(2);
}
