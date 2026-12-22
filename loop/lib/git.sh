# loop/lib/git.sh: the run's worktree and branch, and the only push and pull request a run makes
# (docs/loop-system.md, "Loop A" and "Safety"). Agents never push: their hook refuses it. Source
# common.sh first.

# After an agent step, in the run's worktree: stops the run (stop_run, defined by the caller) if
# the agent changed branch; moves files it left untracked (a throwaway probe spec it couldn't
# delete, say) into $RUN_DIR/leftovers/, so the worktree is clean for the next step and nothing it
# wrote is lost; and notes uncommitted changes, which the script won't review or push.
check_worktree() {
  local step=$1 branch dirty file
  local -a moved=()
  branch=$(git rev-parse --abbrev-ref HEAD)
  [[ $branch == "$RUN_BRANCH" ]] || stop_run "Stopped after $step: the worktree is on $branch, not $RUN_BRANCH."
  while IFS= read -r file; do
    [[ -n $file ]] || continue
    mkdir -p "$RUN_DIR/leftovers/$(dirname "$file")" && mv -- "$file" "$RUN_DIR/leftovers/$file" && moved+=("$file")
  done < <(git ls-files --others --exclude-standard)
  if (( ${#moved[@]} )); then
    echo "After $step, the run moved files the agent left untracked into its folder (leftovers/), out of the branch: ${moved[*]}" \
      >> "$RUN_DIR/notes.txt"
    log "$step: moved ${#moved[@]} untracked file(s) into leftovers/"
  fi
  dirty=$(git status --porcelain)
  if [[ -n $dirty ]]; then
    echo "After $step, the worktree had uncommitted changes, which aren't reviewed or pushed: $(echo "$dirty" | tr '\n' ' ')" \
      >> "$RUN_DIR/attention.txt"
  fi
}

# Creates the run's branch and worktree from origin/$LOOP_BASE_BRANCH, copies the local .env
# into it (it stays on this machine: .env is gitignored) and installs dependencies.
# Sets RUN_BRANCH and RUN_WORKTREE. Returns 1 on failure.
create_run_worktree() {
  local mode=$1 module=$2
  RUN_BRANCH="loop/$mode-$module-$RUN_STAMP"
  RUN_WORKTREE="$LOOP_HOME/.loop/worktrees/$RUN_ID"
  log "Creating worktree $RUN_WORKTREE on branch $RUN_BRANCH from origin/$LOOP_BASE_BRANCH"
  if ! git -C "$LOOP_HOME" worktree add -q -b "$RUN_BRANCH" "$RUN_WORKTREE" "origin/$LOOP_BASE_BRANCH"; then
    log "git worktree add failed"
    return 1
  fi
  cp "$LOOP_HOME/.env" "$RUN_WORKTREE/.env"
  if ! (cd "$RUN_WORKTREE" && pnpm install --frozen-lockfile --silent) > "$RUN_DIR/install.log" 2>&1; then
    log "pnpm install failed in the run's worktree; see $RUN_DIR/install.log"
    return 1
  fi
}

# Pushes the run's branch. With --local, does nothing.
push_run_branch() {
  if [[ ${LOOP_LOCAL:-0} == 1 ]]; then
    log "--local: not pushing $RUN_BRANCH"
    return 0
  fi
  log "Pushing $RUN_BRANCH"
  git -C "$RUN_WORKTREE" push -q -u origin "$RUN_BRANCH"
}

# Opens the run's pull request with <title> and the description in <body-file>, or rewrites its
# description when it's already open. A third argument `draft` opens it as a draft (Loop B). Keeps
# its URL in $RUN_DIR/pr-url. With --local, does nothing.
upsert_pull_request() {
  local title=$1 body_file=$2 draft=${3:-} url
  local -a extra=()
  [[ $draft == draft ]] && extra=(--draft)
  if [[ ${LOOP_LOCAL:-0} == 1 ]]; then return 0; fi
  if [[ -s $RUN_DIR/pr-url ]]; then
    url=$(cat "$RUN_DIR/pr-url")
    log "Updating $url"
    gh pr edit "$url" --body-file "$body_file" > /dev/null
  else
    url=$(cd "$RUN_WORKTREE" && gh pr create --base "$LOOP_BASE_BRANCH" --head "$RUN_BRANCH" \
      --title "$title" --body-file "$body_file" "${extra[@]}" 2>> "$RUN_DIR/gh.stderr") || return 1
    url=$(echo "$url" | grep -o 'https://[^ ]*/pull/[0-9]*' | tail -n 1)
    [[ -n $url ]] || return 1
    echo "$url" > "$RUN_DIR/pr-url"
    log "Opened $url"
  fi
}

# Closes the pull request at <url> with <comment>: Loop B closes a seeded run's pull request as soon
# as it opens, so it stays readable but never merges. With --local, does nothing.
close_pull_request() {
  local url=$1 comment=$2
  if [[ ${LOOP_LOCAL:-0} == 1 ]]; then return 0; fi
  log "Closing $url"
  gh pr close "$url" --comment "$comment" > /dev/null 2>> "$RUN_DIR/gh.stderr"
}
