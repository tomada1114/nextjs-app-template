# Contributing

## Setup

Install the Node.js version in `.node-version`, then:

```sh
scripts/setup.sh
pnpm check:quick
```

The script gets the pnpm version `package.json` pins and installs from the lockfile. A
cloud environment runs the same script.

Use the Node 24 version in `.node-version`; the running version must satisfy
`package.json`'s `devEngines.runtime.version`, which excludes other major versions —
`.node-version` is what a version manager and CI's `node-version-file` install, and
`devEngines` is what `pnpm install` then verifies. `devEngines.runtime.onFail` is an
intentional hard error, and nothing in this repository runs on another Node, so there is
no occasion to reach for the `--config.runtime-on-fail=ignore` override.

Keep `@types/node` on the runtime's major version and at or below its minor, with a
patch-only `~` range, so no declared API is missing from the runtime. `.node-version`
may run ahead of the declaration minor: a Node security release ships before
DefinitelyTyped publishes a matching minor, and the runtime should not wait for it. The
runtime contract tests check this against `.node-version`, and keep the `devEngines`
minimum on the declaration's major and minor. Dependabot leaves major and minor upgrades
of `@types/node` for that deliberate change while continuing patch updates.

The install writes the Git hooks too, and nothing above has to ask for it: `lefthook`
ships its own `postinstall`, which `pnpm-workspace.yaml` allowlists, so every non-CI
`pnpm install` syncs the hooks `lefthook.yml` declares. That postinstall ignores the
exit status of the install it runs, though, so `package.json`'s `prepare` script then
runs `scripts/verify-hooks.mjs`, which installs nothing and fails the install unless a
lefthook pre-commit hook really sits at the path git will use. Installing the hooks is
therefore not a setup step of its own; `pnpm hooks:install` is the repair when the check
says one is needed.

The check itself skips, rather than fails, in two cases that are meaningless to verify:
`CI` set in the shell, and a `--prod` install, which never pulls `lefthook` into
`node_modules` at all. Beyond that, three things still leave a clone without the gate,
each of them deliberate or on screen: `pnpm install --ignore-scripts`, which runs
neither lifecycle script; setting `ALLOW_MISSING_GIT_HOOKS=1`, the documented opt-out
for a machine that genuinely cannot have a Git hook, which every failure message names;
and removing the hooks by hand after the install. `LEFTHOOK=0` is a fourth way, and not
an on-screen one — it leaves the hook installed and this check green while disabling the
gate at every commit; AGENTS.md's "Enforcement layers" explains why nothing here catches
it.

For local page and API work, follow the [README quick start](README.md#quick-start),
including the example API call that checks the setup.

Useful focused commands are `pnpm check:source`, `pnpm test`, and `pnpm test:coverage`.
Neither of the last two is the whole suite: both filter out the `smoke` project, which
serves the output of `pnpm build` with `next start` and asserts over HTTP, and which
refuses to run against a missing or stale build rather than reporting on one. Run that
one with `pnpm build && pnpm run test:smoke`; `pnpm check:source` runs both halves, in
that order.

## Dependency cooldown

The dependency cooldown in `pnpm-workspace.yaml` is off until the app's first release,
which restores seven days
([the procedure](.agents/skills/starting-an-app/SKILL.md#before-the-first-release)).
From then on it is fail-closed. If an urgent security fix is younger than seven days, a
maintainer may add the exact package and version to `minimumReleaseAgeExclude` in the
same reviewed PR as the lockfile update. Record the advisory and why waiting is riskier,
remove the exception after the version ages out, and never use a broad package-only or
wildcard exclusion.

## Pull requests

Create a feature branch, keep commits focused, and use a Conventional Commit PR title.
Run `pnpm check:source` before requesting review.

Nothing here is published, so a change is not sized by a version number. What decides
whether a pull request also has to touch a test or a document is what the change is
observable as: behavior a caller outside the process can see needs its test updated in
the same pull request, and a rule that changed needs the file that owns that rule
changed with it. AGENTS.md says which surfaces are observable and which are private; the
`updating-docs` skill says when a change reaches `README.md` or this file.
