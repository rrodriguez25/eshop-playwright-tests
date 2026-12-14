/**
 * Reading Playwright specs as source with the TypeScript compiler: the helpers both the claims
 * scanner (`scenarios/scan.ts`) and the tag scanner (`tags/scan.ts`) walk the specs with.
 */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const TEST_VARIANTS = new Set(['fail', 'skip', 'fixme', 'only']);
const DESCRIBE_VARIANTS = new Set(['serial', 'parallel', 'only', 'skip', 'fixme']);

/** Every `.ts` file under `dir`, recursively. */
export function specFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return specFiles(full);
    return entry.name.endsWith('.ts') ? [full] : [];
  });
}

const isTestIdentifier = (node: ts.Node) => ts.isIdentifier(node) && node.text === 'test';

/** `test(...)` → '', `test.fail(...)` → 'fail', and so on; null for anything that isn't a test call. */
export function testVariant(call: ts.CallExpression): string | null {
  const callee = call.expression;
  if (isTestIdentifier(callee)) return '';
  if (ts.isPropertyAccessExpression(callee) && isTestIdentifier(callee.expression) && TEST_VARIANTS.has(callee.name.text)) {
    return callee.name.text;
  }
  return null;
}

/** `test.describe(...)` → '', `test.describe.skip(...)` → 'skip', and so on; null for anything else. */
export function describeVariant(call: ts.CallExpression): string | null {
  let callee = call.expression;
  let variant = '';
  if (ts.isPropertyAccessExpression(callee) && DESCRIBE_VARIANTS.has(callee.name.text)) {
    variant = callee.name.text;
    callee = callee.expression;
  }
  const isDescribe = ts.isPropertyAccessExpression(callee) && isTestIdentifier(callee.expression) && callee.name.text === 'describe';
  return isDescribe ? variant : null;
}

/**
 * A title argument's text: a string's value, a template's source between the backticks, or the
 * source of any other expression (a variable's name), so a test can still be named.
 */
export function titleText(node: ts.Node | undefined, source: ts.SourceFile): string | null {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.getText(source).slice(1, -1);
  return node.getText(source);
}

export const isFunction = (node: ts.Node | undefined): node is ts.ArrowFunction | ts.FunctionExpression =>
  node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));
