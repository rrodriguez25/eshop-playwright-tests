Write the next batch of tests for the {{module}} module's catalog, on the branch you're on.

These rows still owe a test, with the layers each one owes:

{{rows}}

Take one batch from them, the way the skill's step 1 groups rows: rows that need the same data
go together. Keep it small enough to review in one pass, about ten tests or fewer. Write its
tests, run them, check coverage, and commit. Then stop: the run reviews this batch before it
starts the next one. Leave the other rows for later batches.

A row you take but can't test (a layer the suite can't reach, or no requirement eShop enforces)
stays unclaimed: list it in `rows` with result `set-aside` and say why in `note`. The run won't
offer it again.

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, every row you took in `rows`, what you `added`, the `bugs` you logged, what a person
must do by hand in `todo`, anything else worth knowing in `notes`, what the tests leave in eShop in
`data`, and the `checks` you ran with their counts. Don't list rows left for later batches: the
run tracks them.

{{notes}}
