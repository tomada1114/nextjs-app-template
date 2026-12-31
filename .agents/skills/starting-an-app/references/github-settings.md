# The GitHub settings a new repository needs

"Use this template" copies files, not settings, so a new repository starts with none of
these. An admin turns each on once, before the first pull request merges. Every item is
a remote write the owner signs off on; an agent prepares and verifies, and does not run
it. The label set is the exception: an agent may run `pnpm repo:labels` when its task
needs the labels.

- **Secret scanning** and **push protection** (Settings › Advanced Security): the
  server-side net for a secret the pre-commit guard does not recognise, or that a
  skipped hook never saw. Push protection refuses a detected secret at `git push`.
- **Private vulnerability reporting**: `SECURITY.md` and
  `.github/ISSUE_TEMPLATE/config.yml` send a reporter to the private advisory form,
  which is a dead link until this is on.
- **Dependabot alerts** and **Dependabot security updates**: `.github/dependabot.yml`
  configures version updates only. Alerts on a vulnerable dependency, and the pull
  requests that fix one, are separate switches.
- **The `main` ruleset**, applied by `pnpm repo:ruleset` from
  `.github/rulesets/main.json` with an admin's token. It blocks deletion of and
  force-pushes to the default branch, and requires a pull request whose required checks
  are green.
  - It asks for no approving review, since the owner works alone beside agents.
  - `bypass_actors` is empty on purpose. An agent's `gh` runs with the owner's token, so
    a bypass the owner holds is one every agent holds, and the ruleset is the only
    server-side net between `gh pr merge` and a red merge. An emergency change goes
    through a pull request too.
  - The script creates or updates a ruleset and never deletes one.
  - When the app renames or drops a CI job, edit `.github/rulesets/main.json` in the
    same change and run the script again. `tests/ruleset-contexts.test.ts` fails while
    the two disagree, so a renamed job fails locally instead of leaving every pull
    request waiting on a check that never arrives.
- **The label set**, created by `pnpm repo:labels` from `.github/labels.yml`. The
  labelling workflow only applies a label that already exists.
- **Codex code review**, if the owner uses it: turned on per repository in Codex's own
  settings. It reads AGENTS.md's "Code Review Rules".
