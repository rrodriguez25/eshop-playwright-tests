Review the nit fixes for batch {{n}} of the {{module}} module: the commits {{base}}..{{head}}
on the branch you're on, and nothing before them. The batch itself already passed your review;
don't review it again.

The nits the writer was asked to fix:

{{findings}}

The nits it disputed instead, with its reasons:

{{disputed}}

Check that:

- each nit is fixed the way it asked, or its dispute is sound;
- the fixes are correct: a fix to a wait, a locator or a type still proves what the test claims;
- the commits change nothing beyond the nits.

Run each spec the commits changed with `--repeat-each={{repeat_each}}`, headless.

Your verdict decides what happens to these commits only:

- `pass`: the fixes stay. Anything small you notice is a `nit` finding; it goes to the person
  merging, not back to the writer. A dispute you disagree with is a `nit` finding too.
- `changes-needed`: a fix is wrong, breaks something, or goes beyond its nit. The run then drops
  these commits and pushes the batch as it passed, with the original nits for the person merging.

Answer with the JSON this run asks for: `status` (pass or changes-needed), a short `summary`,
your `findings` most severe first, one `tests` entry per test these commits changed, and the
`checks` you ran with their counts.

{{notes}}
