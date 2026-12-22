Triage the failures of a Regression run of this suite.

The run's evidence is in {{evidence}}: the files the skill describes, with eShop's source at the
commit the run tested in `eshop/`. The local eShop runs that same commit, so you can rerun a
failing test to see whether it reproduces.

The failures:

{{failures}}

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, and your `findings`. Every failure above is in exactly one finding, named by its full
title as listed. Each finding has its `kind`, `tests`, `cause`, `evidence` and `confidence`; a test
issue or an eShop bug also has the `writer`'s instruction, and an eShop bug its `bug` fields.
