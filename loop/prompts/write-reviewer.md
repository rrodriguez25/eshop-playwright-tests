Review one batch of tests for the {{module}} module: the commits {{base}}..{{head}} on the
branch you're on. The base for the conventions and skills is {{base}}.

What the writer says the batch does:

{{batch}}

Run each changed spec with `--repeat-each={{repeat_each}}`, headless.

Answer with the JSON this run asks for: `status` (pass, changes-needed, or needs-human with a
`reason`), a short `summary`, your `findings` most severe first, one `tests` entry per test in the
batch, and the `checks` you ran with their counts.

{{notes}}
