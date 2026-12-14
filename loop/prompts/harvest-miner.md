Harvest rows for the {{module}} module from tests that already exist and claim no row, on the
branch you're on, following the skill's "Harvest: rows from existing tests".

The tests that claim no row, from every module:

{{items}}

Claim an existing row from any catalog when one states what a test checks; write new rows only
in the {{module}} catalog. Account for every test offered: in `claimed` with its rows, or in
`not_claimed` with why. Commit, and stop. The run checks the same as the Harvest procedure's Check step, refuses
a spec diff that isn't only claims(), pushes, and opens a pull request whose description is your
answer; merging it approves the rows and the claims.

Note in `notes` anything the skill's harvest procedure didn't anticipate.

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, every row you added in `rows`, `kinds`, `suspected` defects, `claimed` and
`not_claimed`, `gaps`, `questions`, `warnings`, `todo`, `notes`, `data`, and the `checks` you ran with their
counts.

{{notes}}
