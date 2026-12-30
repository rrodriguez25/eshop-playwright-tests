import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addBug, markFixed, markObsolete, newBugId, parseBugs, type BugEntry } from './bug-list';

const ID = 'issue-2026-11-25-00001';

const existing: Record<string, BugEntry> = {
  'issue-2026-11-25-49350': { title: 'First', priority: 'medium', status: 'open' },
  'issue-2026-11-25-35712': { title: 'Second', priority: 'low', status: 'fixed', fixedOn: '2026-12-21', fixedBy: 'developer', fix: 'https://github.com/rrodriguez25/eShop/pull/2' },
};

test('Bug list - parseBugs rejects an id that is not issue-<year>-<month>-<day>-<5 digits>', () => {
  assert.throws(() => parseBugs({ 'item-404-empty-body': { title: 't', priority: 'low', status: 'open' } }),
    { message: /bugs\.json: "item-404-empty-body" must be named issue-YYYY-MM-DD-NNNNN/ });
});

test('Bug list - parseBugs rejects an entry with an invalid status', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 't', priority: 'low', status: 'closed' } }),
    { message: `bugs.json: "${ID}".status must be "open" or "fixed" or "obsolete"` });
});

test('Bug list - parseBugs rejects an entry without a title', () => {
  assert.throws(() => parseBugs({ [ID]: { priority: 'low', status: 'open' } }), { message: new RegExp(`"${ID}"\\.title`) });
});

test('Bug list - parseBugs rejects an unknown field', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 't', priority: 'low', status: 'open', notes: 'n' } }),
    { message: `bugs.json: "${ID}".notes is not a known field` });
});

test('Bug list - parseBugs keeps the fields in file order', () => {
  const parsed = parseBugs({ [ID]: { status: 'open', title: 't', module: 'item', priority: 'low' } });

  assert.deepEqual(Object.keys(parsed[ID] ?? {}), ['status', 'title', 'module', 'priority']);
});

test('Bug list - newBugId is issue-, the given day, then 5 digits padded with zeros', () => {
  assert.equal(newBugId(new Date(2026, 10, 27), [], () => 4821), 'issue-2026-11-27-04821');
});

test('Bug list - newBugId draws again when the id is already taken', () => {
  const draws = [49350, 777];

  const id = newBugId(new Date(2026, 10, 25), Object.keys(existing), () => draws.shift() ?? 0);

  assert.equal(id, 'issue-2026-11-25-00777');
});

test('Bug list - newBugId always passes the bugs.json id check', () => {
  const id = newBugId(new Date(), [], () => 99999);

  assert.doesNotThrow(() => parseBugs({ [id]: { title: 't', priority: 'low', status: 'open' } }));
});

test('Bug list - addBug appends the bug as open, after the existing ones', () => {
  const bugs = addBug(existing, 'issue-2026-11-27-04821', { title: 'Third', priority: 'high', module: 'cart' });

  assert.deepEqual(Object.keys(bugs), ['issue-2026-11-25-49350', 'issue-2026-11-25-35712', 'issue-2026-11-27-04821']);
  assert.deepEqual(bugs['issue-2026-11-27-04821'], { title: 'Third', priority: 'high', status: 'open', module: 'cart' });
});

test('Bug list - addBug rejects an id that is already used', () => {
  assert.throws(() => addBug(existing, 'issue-2026-11-25-49350', { title: 'Dup', priority: 'low' }),
    { message: 'bugs.json already has "issue-2026-11-25-49350"' });
});

test('Bug list - addBug rejects an entry bugs.json would reject', () => {
  assert.throws(() => addBug(existing, 'issue-2026-11-27-04821', { title: '', priority: 'low' }),
    { message: 'bugs.json: "issue-2026-11-27-04821".title must be a non-empty string' });
});

const FIX_URL = 'https://github.com/rrodriguez25/eShop/pull/1';

test('Bug list - parseBugs keeps fixedOn, fixedBy and fix on a fixed bug, in file order', () => {
  const parsed = parseBugs({ [ID]: { title: 't', priority: 'low', status: 'fixed', fixedOn: '2026-12-21', fixedBy: 'issue-fixer', fix: FIX_URL } });

  assert.equal(parsed[ID]?.fixedOn, '2026-12-21');
  assert.equal(parsed[ID]?.fix, FIX_URL);
  assert.deepEqual(Object.keys(parsed[ID] ?? {}), ['title', 'priority', 'status', 'fixedOn', 'fixedBy', 'fix']);
});

test('Bug list - parseBugs keeps fix on an open bug, a fix no run has confirmed yet', () => {
  const parsed = parseBugs({ [ID]: { title: 't', priority: 'low', status: 'open', fix: FIX_URL } });

  assert.equal(parsed[ID]?.fix, FIX_URL);
});

test('Bug list - parseBugs rejects a fixedOn that is not YYYY-MM-DD', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 't', priority: 'low', status: 'fixed', fixedOn: '2026-1-5' } }),
    { message: `bugs.json: "${ID}".fixedOn must be a date written YYYY-MM-DD` });
});

test('Bug list - parseBugs rejects a fix that is not an https:// link', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 't', priority: 'low', status: 'fixed', fix: 'github.com/x' } }),
    { message: `bugs.json: "${ID}".fix must be a link starting https://` });
});

test('Bug list - parseBugs rejects fixedOn on an open bug', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 't', priority: 'low', status: 'open', fixedOn: '2026-12-21' } }),
    { message: `bugs.json: "${ID}".fixedOn is allowed only on a fixed bug` });
});

test('Bug list - parseBugs accepts found manual, a bug a person logged by hand', () => {
  const bugs = parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'open', found: 'manual' } });

  assert.equal(bugs[ID]?.found, 'manual');
});

test('Bug list - parseBugs accepts found triage', () => {
  const bugs = parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'open', found: 'triage' } });

  assert.equal(bugs[ID]?.found, 'triage');
});

test('Bug list - parseBugs rejects a fixedBy other than issue-fixer or developer', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'fixed', fixedOn: '2026-12-29', fixedBy: 'robot', fix: FIX_URL } }), /fixedBy/);
});

test('Bug list - parseBugs rejects fixedBy on an open bug', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'open', fixedBy: 'developer' } }), /fixedBy is allowed only on a fixed bug/);
});

test('Bug list - parseBugs rejects a fixed bug without fixedOn, fixedBy and fix, naming what is missing', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'fixed', fixedOn: '2026-12-29' } }),
    new RegExp(`"${ID}" is fixed, so it needs fixedBy and fix`));
});

const OPEN_A = 'issue-2026-12-01-11111';
const OPEN_B = 'issue-2026-12-02-22222';
const openBugs = (): Record<string, BugEntry> => ({
  [OPEN_A]: { title: 'A', priority: 'high', status: 'open', module: 'ordering' },
  [OPEN_B]: { title: 'B', priority: 'low', status: 'open' },
});
const FIXED = { fixedBy: 'issue-fixer', fix: FIX_URL, fixedOn: '2026-12-29' };

test('Bug list - markFixed sets status, fixedOn, fixedBy and fix and keeps the other bugs as they are', () => {
  const bugs = markFixed(openBugs(), OPEN_A, FIXED);

  assert.deepEqual(bugs[OPEN_A], { title: 'A', priority: 'high', status: 'fixed', module: 'ordering', fixedOn: '2026-12-29', fixedBy: 'issue-fixer', fix: FIX_URL });
  assert.deepEqual(bugs[OPEN_B], openBugs()[OPEN_B]);
  assert.deepEqual(Object.keys(bugs), [OPEN_A, OPEN_B]);
});

test('Bug list - markFixed replaces a fix already on the open bug', () => {
  const given = openBugs();
  given[OPEN_B] = { title: 'B', priority: 'low', status: 'open', fix: 'https://github.com/rrodriguez25/eShop/pull/9' };

  const bugs = markFixed(given, OPEN_B, { ...FIXED, fixedBy: 'developer' });

  assert.equal(bugs[OPEN_B]?.fix, FIX_URL);
  assert.deepEqual(Object.keys(bugs[OPEN_B] ?? {}), ['title', 'priority', 'status', 'fix', 'fixedOn', 'fixedBy']);
});

test('Bug list - markFixed refuses an unknown id', () => {
  assert.throws(() => markFixed(openBugs(), 'issue-2026-12-29-99999', FIXED), /no bug "issue-2026-12-29-99999" in bugs\.json/);
});

test('Bug list - markFixed refuses a bug already fixed', () => {
  const fixed = markFixed(openBugs(), OPEN_A, FIXED);

  assert.throws(() => markFixed(fixed, OPEN_A, FIXED), /is already fixed/);
});

test('Bug list - markFixed refuses a fixedBy other than issue-fixer or developer', () => {
  assert.throws(() => markFixed(openBugs(), OPEN_A, { ...FIXED, fixedBy: 'robot' }), /fixedBy/);
});

test('Bug list - markFixed refuses a fix that is not an https link', () => {
  assert.throws(() => markFixed(openBugs(), OPEN_A, { ...FIXED, fix: 'http://example.com/pull/1' }), /https/);
});

test('Bug list - markFixed leaves the bugs it was given unchanged', () => {
  const given = openBugs();

  markFixed(given, OPEN_A, FIXED);

  assert.deepEqual(given, openBugs());
});

const REMOVED_BY = 'https://github.com/dotnet/eShop/commit/669682e724306a48f6c6ec4c8afea941658bf3a7';
const OBSOLETE = { removedBy: REMOVED_BY, obsoleteOn: '2026-12-29' };

test('Bug list - parseBugs keeps obsoleteOn and removedBy on an obsolete bug', () => {
  const bugs = parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'obsolete', obsoleteOn: '2026-12-29', removedBy: REMOVED_BY } });

  assert.deepEqual(bugs[ID], { title: 'T', priority: 'low', status: 'obsolete', obsoleteOn: '2026-12-29', removedBy: REMOVED_BY });
});

test('Bug list - parseBugs rejects an obsolete bug without obsoleteOn and removedBy, naming what is missing', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'obsolete', obsoleteOn: '2026-12-29' } }),
    new RegExp(`"${ID}" is obsolete, so it needs removedBy`));
});

test('Bug list - parseBugs rejects obsoleteOn and removedBy on a bug that is not obsolete', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'open', removedBy: REMOVED_BY } }), /removedBy is allowed only on an obsolete bug/);
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'open', obsoleteOn: '2026-12-29' } }), /obsoleteOn is allowed only on an obsolete bug/);
});

test('Bug list - parseBugs rejects a removedBy that is not an https link and an obsoleteOn that is not a date', () => {
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'obsolete', obsoleteOn: '2026-12-29', removedBy: 'commit 669682e' } }), /removedBy must be a link starting https/);
  assert.throws(() => parseBugs({ [ID]: { title: 'T', priority: 'low', status: 'obsolete', obsoleteOn: '29/12/2026', removedBy: REMOVED_BY } }), /obsoleteOn must be a date/);
});

test('Bug list - markObsolete sets status, obsoleteOn and removedBy and keeps the other bugs as they are', () => {
  const bugs = markObsolete(openBugs(), OPEN_A, OBSOLETE);

  assert.deepEqual(bugs[OPEN_A], { title: 'A', priority: 'high', status: 'obsolete', module: 'ordering', obsoleteOn: '2026-12-29', removedBy: REMOVED_BY });
  assert.deepEqual(bugs[OPEN_B], openBugs()[OPEN_B]);
});

test('Bug list - markObsolete refuses an unknown id, a bug that is not open and a removedBy that is not an https link', () => {
  assert.throws(() => markObsolete(openBugs(), 'issue-2026-12-29-99999', OBSOLETE), /no bug "issue-2026-12-29-99999" in bugs\.json/);
  assert.throws(() => markObsolete(markFixed(openBugs(), OPEN_A, FIXED), OPEN_A, OBSOLETE), /is fixed, so it can't become obsolete/);
  assert.throws(() => markObsolete(markObsolete(openBugs(), OPEN_A, OBSOLETE), OPEN_A, OBSOLETE), /is already obsolete/);
  assert.throws(() => markObsolete(openBugs(), OPEN_A, { ...OBSOLETE, removedBy: 'http://example.com' }), /https/);
});

test('Bug list - markFixed refuses an obsolete bug', () => {
  assert.throws(() => markFixed(markObsolete(openBugs(), OPEN_A, OBSOLETE), OPEN_A, FIXED), /is obsolete, so it can't be fixed/);
});
