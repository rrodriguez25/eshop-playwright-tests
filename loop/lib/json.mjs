// JSON helpers for the loop's bash scripts (Git Bash on Windows has no jq).
//
//   node json.mjs result <result.json> <answer.json>
//     Reads a `claude -p --output-format json` result, writes its structured_output to
//     <answer.json> when there is one, and prints one tab-separated line:
//     subtype, is_error, answer status (or "-"), total_cost_usd, num_turns, denied calls, and
//     api_error ("usage_limit_reached" when Claude's usage limit refused the call) or "-".
//   node json.mjs render <template.md> <out.md> KEY=VALUE|KEY=@file ...
//     Replaces each {{KEY}} in the template; @file inserts the file's text. A placeholder left
//     unfilled is an error, so a prompt never goes out with a gap in it.
//   node json.mjs get <file.json> <key>
//     Prints a top-level value: a string as it is, anything else as JSON, nothing when absent.
import { readFileSync, writeFileSync } from 'node:fs';

const [command, ...args] = process.argv.slice(2);

if (command === 'result') {
  const [resultFile, answerFile] = args;
  let result;
  try {
    result = JSON.parse(readFileSync(resultFile, 'utf8'));
  } catch {
    console.log(['no-json', 'true', '-', '0', '0', '0', '-'].join('\t'));
    process.exit(0);
  }
  const answer = result.structured_output;
  if (answer !== undefined && answer !== null) writeFileSync(answerFile, JSON.stringify(answer, null, 2));
  console.log(
    [
      result.subtype ?? 'unknown',
      String(result.is_error ?? true),
      typeof answer?.status === 'string' ? answer.status : '-',
      String(result.total_cost_usd ?? 0),
      String(result.num_turns ?? 0),
      String(result.permission_denials?.length ?? 0),
      typeof result.api_error === 'string' && result.api_error ? result.api_error : '-',
    ].join('\t'),
  );
} else if (command === 'render') {
  const [template, out, ...pairs] = args;
  let text = readFileSync(template, 'utf8');
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at < 1) throw new Error(`not KEY=VALUE: ${pair}`);
    const key = pair.slice(0, at);
    let value = pair.slice(at + 1);
    if (value.startsWith('@')) value = readFileSync(value.slice(1), 'utf8').trimEnd();
    text = text.split(`{{${key}}}`).join(value);
  }
  const left = text.match(/\{\{\w+\}\}/g);
  if (left) throw new Error(`unfilled placeholders in ${template}: ${[...new Set(left)].join(', ')}`);
  writeFileSync(out, text);
} else if (command === 'get') {
  const [file, key] = args;
  const value = JSON.parse(readFileSync(file, 'utf8'))[key];
  if (value !== undefined && value !== null) console.log(typeof value === 'string' ? value : JSON.stringify(value));
} else {
  console.error(`usage: json.mjs result|render|get ...`);
  process.exit(2);
}
