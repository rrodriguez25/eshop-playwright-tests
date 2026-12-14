/**
 * Reads the tags of every test from the specs' source with the TypeScript compiler, so `check:tags`
 * knows each test's tags without running Playwright. Tags are read from `test.describe` only
 * (conventions §9); a test that carries its own `tag` is recorded, so the check can refuse it.
 * The row tags `claims()` adds at runtime are not read as tags: its row ids are read as claims.
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { repoRelative } from '../paths';
import { describeVariant, isFunction, specFiles, testVariant, titleText } from '../spec-ast';
import type { Problem } from '../types';

export interface TaggedTest {
  /** Repo-relative, forward slashes: `tests/api/catalog.api.spec.ts`. */
  file: string;
  line: number;
  /** Describe titles and the test title joined with ` › `. */
  title: string;
  /** The literal tags of the enclosing describes, deduplicated, outermost first. */
  tags: string[];
  /** Row ids from the test's `claims()`, [] if it claims none. */
  claimedIds: string[];
  /** False for a test at a file's top level. */
  insideDescribe: boolean;
  /** The test's own details, or its `claims()` third argument, has a `tag` property. */
  ownTag: boolean;
}

const NON_LITERAL = 'tags must be string literals (or an array of them) so check:tags can read them';
const UNREADABLE =
  'details must be an object literal with plain keys (no variable, spread, shorthand or computed key) so check:tags can read its tags';

/**
 * True when a details argument could carry a tag the scan can't see: anything but an object
 * literal whose keys are all written out. A `claims()` call is read on its own and never counts.
 */
function unreadableDetails(node: ts.Node): boolean {
  if (isClaimsCall(node)) return false;
  if (!ts.isObjectLiteralExpression(node)) return true;
  return node.properties.some((p) =>
    !(ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) || ts.isComputedPropertyName(p.name));
}

const isStringish = (node: ts.Node): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);

const isClaimsCall = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'claims';

/** The `tag` property of an object literal, or undefined when there is none. */
function tagProperty(node: ts.Node | undefined): ts.PropertyAssignment | undefined {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined;
  return node.properties.find((p): p is ts.PropertyAssignment =>
    ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === 'tag');
}

/** A tag value's strings, or null when it isn't a string literal or an array of them. */
function literalTags(value: ts.Expression): string[] | null {
  if (isStringish(value)) return [value.text];
  if (ts.isArrayLiteralExpression(value) && value.elements.every(isStringish)) {
    return value.elements.map((element) => (isStringish(element) ? element.text : ''));
  }
  return null;
}

function claimedIds(call: ts.CallExpression): string[] {
  const first = call.arguments[0];
  if (!first) return [];
  return literalTags(first) ?? [];
}

interface Context {
  describes: string[];
  tags: string[];
}

function scanFile(file: string, repoRoot: string, tests: TaggedTest[], problems: Problem[]): void {
  const relativeFile = repoRelative(file, repoRoot);
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const lineOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

  const visit = (node: ts.Node, context: Context | null): void => {
    if (ts.isCallExpression(node)) {
      const title = titleText(node.arguments[0], source);
      const last = node.arguments[node.arguments.length - 1];
      if (describeVariant(node) !== null && title !== null) {
        const tags = [...(context?.tags ?? [])];
        for (const argument of node.arguments.slice(1, -1)) {
          if (unreadableDetails(argument)) {
            problems.push({ level: 'error', where: `${relativeFile}:${lineOf(node)}`, message: UNREADABLE });
            continue;
          }
          const property = tagProperty(argument);
          if (!property) continue;
          const read = literalTags(property.initializer);
          if (read === null) {
            problems.push({ level: 'error', where: `${relativeFile}:${lineOf(node)}`, message: NON_LITERAL });
            continue;
          }
          for (const tag of read) if (!tags.includes(tag)) tags.push(tag);
        }
        const inner: Context = { describes: [...(context?.describes ?? []), title], tags };
        node.arguments.forEach((argument) => visit(argument, inner));
        return;
      }
      if (testVariant(node) !== null && title !== null && isFunction(last)) {
        const middle = node.arguments.slice(1, -1);
        if (middle.some(unreadableDetails)) {
          problems.push({ level: 'error', where: `${relativeFile}:${lineOf(node)}`, message: UNREADABLE });
        }
        const claims = middle.find(isClaimsCall);
        const ownTag = middle.some((argument) => tagProperty(argument) !== undefined)
          || (claims !== undefined && tagProperty(claims.arguments[2]) !== undefined);
        tests.push({
          file: relativeFile,
          line: lineOf(node),
          title: [...(context?.describes ?? []), title].join(' › '),
          tags: [...(context?.tags ?? [])],
          claimedIds: claims ? claimedIds(claims) : [],
          insideDescribe: context !== null,
          ownTag,
        });
      }
    }
    ts.forEachChild(node, (child) => visit(child, context));
  };
  visit(source, null);
}

/** Every test under `testsDir` with its tags and claimed rows, and every tag written so it can't be read. */
export function scanTags(testsDir: string, repoRoot: string): { tests: TaggedTest[]; problems: Problem[] } {
  const tests: TaggedTest[] = [];
  const problems: Problem[] = [];
  for (const file of specFiles(testsDir).sort()) scanFile(file, repoRoot, tests, problems);
  return { tests, problems };
}
