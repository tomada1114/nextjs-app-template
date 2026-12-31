# What each enforcement layer can and cannot see

Read before adding a rule, or when deciding which layer should hold one. AGENTS.md's
"Enforcement layers" table names the layers; this file has the reasons and the gaps.

## The hook installs itself, and is verified

`lefthook` ships its own `postinstall`, which `pnpm-workspace.yaml`'s `allowBuilds`
allows, so every non-CI `pnpm install` writes the hook. That postinstall cannot fail: it
never reads the exit status of the `lefthook install -f` it spawns, so an install that
could not write the hook leaves `pnpm install` green and the gate absent.

`package.json`'s `prepare` script therefore runs `scripts/verify-hooks.mjs` afterwards.
It installs nothing. It fails the install with an `ERR_HOOKS_*` report unless
`lefthook.yml` declares a `pre-commit` block and a lefthook hook sits at the path
`git rev-parse --git-path hooks` names. Both halves are checked because
`lefthook install` writes a blank config and calls that success; the path is resolved
because `core.hooksPath` and a linked worktree both move it legitimately.
`pnpm check:source` starts with the same verifier.

It skips where the question is meaningless: `CI` set, a directory that is not a Git work
tree root, or an install with no `lefthook` in `node_modules`.

## How a clone can still lack the gate

- `pnpm install --ignore-scripts` runs neither lifecycle script.
- `ALLOW_MISSING_GIT_HOOKS=1` is the documented opt-out for a machine that cannot have
  the hook; every failure message names it.
- Someone removes the hooks by hand after the install.
- `LEFTHOOK=0` is the invisible one: the hook stays installed and `pnpm hooks:verify`
  stays green while every commit made with it skips the gate. Nothing in the repository
  watches for it.

## What reaches a pull request without a local gate

An edit made in GitHub's web UI or API, a commit from a clone or a tool without the
hook, and a conflict resolution concluded with `git rebase --continue`, which commits
without running pre-commit. A plain `git commit` at the rebase stop and
`git merge --continue` do run `check:staged` and `agents:check`.

Only CI and the ruleset stand in front of these. CI does not re-run the staged secret
guard; `security-audit.yml` runs a redacted full-history gitleaks scan on every pull
request instead, which catches a leak even when a later commit removed it. The two
detectors have different rules, so this is a second net and not an equivalent.

## What no layer sees

- A shell command that reads a secret path outside a commit (`cat .env`,
  `cp .env /tmp/x`): the hook inspects only what is staged.
- A hand-edited `pnpm-lock.yaml`: a regenerated lockfile is an ordinary commit, and a
  diff cannot tell the two apart.

Both hold as instructions in AGENTS.md. Do not close them with a hook or a permission
rule that only one agent reads; the other agent and every person would still pass.

## Why the hook does not judge a weakened gate

The hook does not stop a commit from deleting a workflow, relaxing a config or lowering
a threshold. Those are judgment calls, and a reader of the pull request can weigh one
and disagree. A hook that blocks legitimate work teaches its author to reach for
`--no-verify`, which disables the secret check along with everything else. A narrow hook
that never fires on intended work protects more than a broad one people route around.

`scripts/lib/guard/` is therefore scoped to one question: is a staged path, or its
content, secret-shaped.
