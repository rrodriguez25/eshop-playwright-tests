Mine the {{module}} module's scenario catalog, on the branch you're on, following the skill's
procedure from "Before you start" to step 9.

The module's inventory items no row names yet:

{{items}}

Start from these, but don't stop at them: the skill's step 2 follows the data past the module's
screens, and behaviour on a screen some row already names can still be missing. When the list
is empty, the module's surface is named but its behaviour may not be.

Commit the catalog change and stop. The run checks it with `pnpm check:scenarios`, pushes it,
and opens a pull request whose description is your answer; merging it approves the rows.

Answer with the JSON this run asks for: `status` (done, or needs-human with a `reason`), a short
`summary`, every row you added in `rows`, what each kind covers in `kinds`, every `suspected`
defect, `claimable` tests, `gaps`, `questions`, the `warnings` your rows cause and why they're
right, `leftovers`, and the `checks` you ran with their counts.

{{notes}}
