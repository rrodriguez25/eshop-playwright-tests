# loop/lib/git.sh: the run's worktree and branch, and the only push and pull request a run makes
# (docs/loop-system.md, "Loop A" and "Safety"). Agents never push: their hook refuses it. Source
# common.sh first.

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
# description when it's already open. Keeps its URL in $RUN_DIR/pr-url. With --local, does nothing.
upsert_pull_request() {
  local title=$1 body_file=$2 url
  if [[ ${LOOP_LOCAL:-0} == 1 ]]; then return 0; fi
  if [[ -s $RUN_DIR/pr-url ]]; then
    url=$(cat "$RUN_DIR/pr-url")
    log "Updating $url"
    gh pr edit "$url" --body-file "$body_file" > /dev/null
  else
    url=$(cd "$RUN_WORKTREE" && gh pr create --base "$LOOP_BASE_BRANCH" --head "$RUN_BRANCH" \
      --title "$title" --body-file "$body_file" 2>> "$RUN_DIR/gh.stderr") || return 1
    url=$(echo "$url" | grep -o 'https://[^ ]*/pull/[0-9]*' | tail -n 1)
    [[ -n $url ]] || return 1
    echo "$url" > "$RUN_DIR/pr-url"
    log "Opened $url"
  fi
}
