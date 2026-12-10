Harvest rows for the {{module}} module from tests that already exist and claim no row, on the
branch you're on.

The tests that claim no row:

{{items}}

Some of them belong to other modules or check the suite itself. For each test:

1. Read it and decide what its assertions check, and only that.
2. Leave it unclaimed, and say why in `not_claimed`, when it checks the suite's own code
   (fixtures, helpers, the contract validator, how users log in), belongs to another module
   (name the module), or asserts nothing eShop requires.
3. Otherwise find the eShop source the behaviour rests on, the way the skill's steps 2 and 3
   find requirement evidence. If a row in any catalog already states what the test checks, claim
   that row. If none does, write one in this module's catalog following the skill's steps 5 to 7
   and `docs/scenario-catalog.md`: one checkable sentence in business terms, the kind, the screens
   or endpoints it should owe, and a `sourceNote` naming the eShop `file:line`. Write the row for
   what eShop should do; when the test is wrapped in `knownBug`, the row is the correct behaviour
   and its `sourceNote` names the bug's id.
4. Add `claims('<ROW-ID>', '<layer>')` to the test (the layer is its folder's: `tests/ui` is
   `ui`, `tests/api` is `api`), and `claims` to its import from `fixtures/test`. Change nothing
   else in the spec: the run refuses a spec diff that isn't only claims(). Claim only rows whose
   behaviour the assertions check, and split nothing: a test that checks two things claims both
   rows or the one it proves.

Then run `pnpm typecheck`, `pnpm check:scenarios` (0 errors) and `pnpm scenarios:report
{{module}}`, commit, and stop. The run checks the same, pushes, and opens a pull request whose
description is your answer; merging it approves the rows and the claims.

Write down, in `leftovers`, anything this procedure didn't anticipate: the skill's harvest
procedure will be written from this run.

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, every row you added in `rows`, `kinds`, `suspected` defects, `claimed` and
`not_claimed` (one entry per test offered), `gaps`, `questions`, `warnings`, `leftovers`, and the
`checks` you ran with their counts.

{{notes}}
