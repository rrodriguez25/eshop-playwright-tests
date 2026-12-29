A Regression run failed, and its failures were triaged. Act on the findings below, on the branch
you're on. The local eShop runs the commit the run tested.

{{findings}}

For each finding:

- **test-issue, out of date**: eShop changed on purpose. Update the test, its page object or
  service to eShop's new behaviour, as "What to do" says. Keep its `claims()`. When the test's
  title names the old behaviour, retitle it, and change the claimed row's behaviour text in
  `test-tooling/scenarios/<module>.scenarios.json` to match (same row id).
- **test-issue, unreliable**: the test passes or fails against the same eShop. Fix what it does
  too early or shares, as "What to do" says, following the conventions on waiting (§4) and test
  data (§8): wait for a locator state, a response or a polled outcome, never a fixed delay; use
  data the test creates. Its title, `claims()` and row stay as they are. Run it with the repeats
  the conventions give a test fixed for this (§12), headless.
- **test-issue, branch not given**: decide from the cause and evidence which of the two it is, and
  say which in `notes`.
- **eshop-bug**: eShop does the wrong thing. Log it with the `pnpm bugs:add` command given (add
  `--module` if it's missing, and keep its `--found triage`: Loop B found it), then wrap only the step where the bug shows in
  `knownBug('<the id it prints>', async () => { … })`, with a one-line comment naming the bug, as
  the conventions say. Never change eShop.

When "What to do" is wrong once you look at the code, do what the evidence says and explain it in
`notes`. Run each other changed spec headless with `--repeat-each=2`, run `pnpm typecheck`,
`pnpm check:scenarios`, `pnpm check:tags` and `pnpm check:seeded`, each as a command of its own,
and commit.

{{seeded}}

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, `rows` as an empty list (this run writes no new tests), what you `added` or changed, the
`bugs` you logged, what a person must do in `todo`, `notes`, and the `checks` you ran with their
counts.

{{notes}}
