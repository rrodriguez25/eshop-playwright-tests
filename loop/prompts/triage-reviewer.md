Review the fixes for a failed Regression run: the commits {{base}}..{{head}} on the branch you're
on. They update out-of-date tests and log eShop bugs, wrapping the step where each shows in
`knownBug`. The base for the conventions and skills is {{base}}.

The findings the writer acted on:

{{findings}}

What the writer says it did:

{{batch}}

Check each change against its finding: an out-of-date test now matches eShop's new behaviour and
still proves what it claims; an unreliable test now waits for what it depends on or owns its data,
with no fixed delay and no weaker assertion, and passed the repeats the conventions give it (§12); a bug is logged with Expected, Actual and Source, and only the step
where it shows is wrapped. Run each changed spec with `--repeat-each={{repeat_each}}`, headless, and an unreliable test's
spec with the conventions' repeats for it (§12) when that's more.

Answer with the JSON this run asks for: `status` (pass, changes-needed, or needs-human with a
`reason`), a short `summary`, your `findings` most severe first, one `tests` entry per changed
test, and the `checks` you ran with their counts.

{{seeded}}

{{notes}}
