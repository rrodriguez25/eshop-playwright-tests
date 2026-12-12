Mine the {{module}} module's scenario catalog, on the branch you're on, following the skill's
procedure from "Before you start" to step 9.

{{inventory}}

The module's inventory items no row names yet, new ones included:

{{items}}

The inventory is the run's to change, not yours: never edit `test-tooling/inventory/`. When an
item was removed or moved and a row still names it, `pnpm check:scenarios` says so: retire that
row, or point it at what replaced it, following `docs/scenario-catalog.md`, and say which in your
answer. A page or endpoint you find in eShop's source that the inventory doesn't list goes in
`gaps`.

Start from these, but don't stop at them: the skill's step 2 follows the data past the module's
screens, and behaviour on a screen some row already names can still be missing. When the list
is empty, the module's surface is named but its behaviour may not be.

Commit the catalog change and stop. The run checks it with `pnpm check:scenarios`, pushes it,
and opens a pull request whose description is your answer; merging it approves the rows.

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, every row you added in `rows`, what each kind covers in `kinds`, every `suspected`
defect, `claimable` tests, `gaps`, `questions`, the `warnings` your rows cause and why they're
right, what a person must do by hand in `todo`, anything else worth knowing in `notes`, what the
probes left in eShop in `data`, and the `checks` you ran with their counts.

{{notes}}
