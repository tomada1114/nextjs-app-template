# Project Guide

What this application is, and every decision specific to it, is in `docs/`; start at
[docs/README.md](docs/README.md). This file is what every coding agent has to know
before it knows its task: how to check a change, how the source is laid out, and which
decisions need a human. It is written to be copied unchanged into another application.

Codex reads this file and `.agents/skills/` directly. Claude Code reads the same text
through `CLAUDE.md`, which only imports this file, and through one symlink per skill
under `.claude/skills/`. Nothing here depends on a skill, a rule or a setting outside
the repository, so a fresh clone or a cloud environment works the same way.

## Where to write what

| What it is                                                  | Where it goes                              |
| ----------------------------------------------------------- | ------------------------------------------ |
| A value a tool can enforce                                  | The tool's config; never repeated in prose |
| A rule every task needs, whatever it is                     | This file                                  |
| How to do one kind of change, true in any app on this stack | A skill under `.agents/skills/`            |
| What this app is for, its users, its non-goals              | `docs/product.md`                          |
| This app's modules, seams, contracts, and why they are so   | `docs/architecture.md`                     |
| This app's visual direction and its reasons                 | `docs/design.md`                           |
| Set-up and the pull request process, for a person           | `CONTRIBUTING.md`                          |
| The first ten minutes with a checkout                       | `README.md`                                |

- A skill never names a path under `docs/`; it says what kind of document it needs, and
  this table says where that is.
- Write a decision in the present tense, with its reason, in the document that owns the
  subject. There is no decision log and no change log; git and the pull request hold the
  history.
- Every relative link has to resolve; `pnpm agents:check` fails otherwise.

## Set-up and commands

`scripts/setup.sh` prepares a fresh clone or a cloud environment in one step. It is safe
to run again.

```sh
pnpm check:quick   # format check, lint, typecheck, tests: the everyday gate
pnpm check:source  # everything CI runs on the source: the above, the build, the smoke test, coverage
pnpm fix           # ESLint autofix, then Prettier
pnpm test          # tests only; one file: pnpm exec vitest run tests/<name>.test.ts
pnpm test:coverage # tests with the coverage floors enforced
pnpm build         # production build; also type-checks the App Router entry points
pnpm test:smoke    # serves the last `pnpm build` and asserts over HTTP
pnpm agents:check  # skill links, skill contents, AGENTS.md size, document links, MCP pins
pnpm hooks:verify  # is the pre-commit hook really installed; `pnpm hooks:install` repairs it
pnpm clean         # remove build and tool caches; `pnpm clean:deep` also removes node_modules
```

These do not end, or write outside the checkout:

```sh
pnpm dev           # development server on http://localhost:3000; does not end
pnpm start         # serve the last production build; does not end
pnpm repo:labels   # writes to GitHub: create or update labels from .github/labels.yml
pnpm repo:ruleset  # writes to GitHub: apply .github/rulesets/; needs an admin, so a human runs it
```

- Hooks and CI call these scripts and define no check of their own.
- Remove files with `pnpm clean`, not `rm -rf`: the script refuses a path that leaves
  the repository.
- `package.json` pins Node and pnpm, and `pnpm install` fetches both. Do not relax
  `devEngines`, and start a script through `pnpm run` or `pnpm exec`: plain `node` may
  be another version.

### Running a server without taking over the developer's

- Try `pnpm build && pnpm test:smoke` first: it starts its own server on a free port and
  stops it. Start one yourself only for what that cannot show.
- Use a free port (`pnpm dev --port <free>`), and stop that server before your turn
  ends.
- Never stop, restart or bind the developer's server on :3000.
- Open no browser window and take no focus (`open`, `gh … --web`); give the URL instead.

## Validating a change

Run the narrowest check that can fail while you work, then `pnpm check:quick`, and
`pnpm check:source` before a pull request.

| What you changed                                           | The narrowest check that can fail                    |
| ---------------------------------------------------------- | ---------------------------------------------------- |
| A module under `src/`, or a component with a rendered test | `pnpm exec vitest run tests/<name>.test.ts` (`.tsx`) |
| `src/server/env.ts` or `.env.example`                      | `pnpm exec vitest run tests/server-env.test.ts`      |
| A catalog under `messages/`                                | `pnpm exec vitest run tests/messages.test.ts`        |
| `src/proxy.ts` or the locale routing                       | `pnpm exec vitest run tests/proxy.test.ts`           |
| An import that crosses a zone                              | `pnpm exec vitest run tests/boundaries.test.ts`      |
| A page, layout or route under `src/app/`, or any style     | `pnpm build && pnpm test:smoke`                      |
| A script under `scripts/`                                  | `pnpm exec vitest run tests/<script>.test.ts`        |
| A workflow under `.github/workflows/`                      | `pnpm exec vitest run tests/workflows.test.ts`       |
| A skill, this file, `docs/`, or an MCP server entry        | `pnpm agents:check && pnpm test`                     |
| `package.json` or `pnpm-workspace.yaml`                    | `pnpm install && pnpm check:source`                  |

A behavior change starts from a failing test: `developing-test-first`.

## Architecture

```text
src/
├── core/       # framework-free vocabulary and decisions: pure functions, a Result type
├── ai/         # the language-model port and the adapters behind it
├── server/     # the environment read, the composition root, the request handlers
├── i18n/       # the locale list, its routing, the typed message catalogs
├── components/ # UI: shadcn/ui copies under ui/, this app's own beside them
├── app/        # the Next.js App Router tree
└── proxy.ts    # locale detection ahead of every page request
messages/       # one JSON catalog per locale, shaped by en.json
scripts/        # repository automation in .mjs; runs on plain Node
tests/          # every test; none sits beside the source
```

Imports run one way: `app` → `server` → `ai` → `core`, and `app` → `components` →
`core`. `i18n` is a leaf that `app`, `components` and `server` read. `core` names no
framework and no vendor. Only `src/server/env.ts` reads `process.env`. A zone is reached
through what it publishes, never through a private module behind it.

`eslint.config.mjs` holds these edges and the per-file size limit, and
`tests/boundaries.test.ts` asserts the same edges from the module graph.

### What is contract and what is private

Nothing here is published to a registry. The contract is what a caller outside the
process observes (an HTTP route's request, answer and `error.code` values), what a
zone's surface file exports, the locale list, and the message keys. Everything else is
private and free to change. A pull request that changes a contract says so in one line a
caller can act on.

## Skills

Before starting work of a kind below, read that skill's `SKILL.md`; the list an agent
shows at start-up may hold names only.

| Skill                    | Load it when you are working on                                                         |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `starting-an-app`        | turning this template into an app: rename, AI layer, locales, design, GitHub settings   |
| `developing-test-first`  | the order of work on a behavior change or a bug fix under `src/`                        |
| `writing-typescript`     | a `.ts` module or a `.tsx` component under `src/`                                       |
| `writing-tests`          | a test: its body, its file and project, a coverage floor, an `expectTypeOf`             |
| `building-app-routes`    | a page, layout or Route Handler, `src/proxy.ts`, `src/server/`, an environment variable |
| `building-screens`       | the states a screen renders and its accessibility                                       |
| `designing-ui`           | styling, theme tokens, a shadcn/ui component, the design direction                      |
| `localizing-ui`          | a UI string, a catalog under `messages/`, a module under `src/i18n/`                    |
| `integrating-llm`        | the port, an adapter or a recorded fixture of the AI layer under `src/ai/`              |
| `designing-errors`       | an error type or an `ERR_*` code                                                        |
| `running-the-app`        | evidence from a running server that no test asserts                                     |
| `writing-repo-scripts`   | a `.mjs` under `scripts/`                                                               |
| `changing-gates`         | a CI workflow, `lefthook.yml`, a ruleset, or a tool config                              |
| `managing-dependencies`  | adding, bumping or removing a package, or an MCP server's pin                           |
| `merging-dependency-prs` | landing open Dependabot pull requests                                                   |
| `authoring-skills`       | a skill under `.agents/skills/`                                                         |
| `updating-docs`          | whether a change owes a document, and which one                                         |
| `triaging-issues`        | filing, labelling or ranking an issue                                                   |
| `committing-changes`     | making commits, and recovering when the pre-commit hook refuses one                     |
| `opening-pull-requests`  | opening a pull request, or updating the one already open                                |

## Security and human approval

- **Commit, push and pull request need a human's request**, given in the session or by a
  [standing exception](#standing-exceptions).
- Never read or write `.env*` (the `.example`, `.sample` and `.template` variants are
  fine) or anything under `secrets/`: no `cat`, no `grep`, no copy. `.env.example` and
  `src/server/env.ts` list every name the process reads.
- Never write a credential into a tracked file.
- Never pass `--no-verify`, never switch the hook off through the environment, never
  force-push.
- `pnpm-lock.yaml` is generated by `pnpm install`, never edited by hand.
- A new dependency or MCP server is proposed with its reasons and waits for a yes.
- Read or change an agent's permission settings (`.claude/settings*.json`,
  `.codex/rules/`) only when the owner asks for it in that session.
- **Never weaken a gate to make a run pass**: no lowered coverage floor, no new
  `coverage.exclude` entry, no removed or relaxed lint rule, workflow or supply-chain
  setting, no dropped `--frozen-lockfile`, no `@ts-ignore`, no blanket `eslint-disable`,
  no skipped or deleted test. If a gate is wrong, say so and let a human decide.
- When a command is denied, by a setting, a hook or a person, do not look for another
  spelling of it. Fix what made it look necessary, or stop and ask.

### Standing exceptions

A request that loads one of these skills is the sign-off for exactly the writes listed,
for that request only:

- `committing-changes`: commits on the current branch, and pushing that branch when the
  request asked for a push.
- `opening-pull-requests`: pushing the current branch, `gh pr create` for it, and
  `gh pr edit` on its own open pull request.
- The owner asking for an issue: `gh issue create` for each issue asked for, with the
  labels `triaging-issues` gives it. An issue you thought of yourself is drafted in the
  reply and waits for a yes.

None of them covers a merge, a force-push, a push to the default branch, a bypassed
hook, a weakened gate or a new dependency.

## Enforcement layers

| Layer                 | Fires on       | Applies to             | Holds                                                               |
| --------------------- | -------------- | ---------------------- | ------------------------------------------------------------------- |
| `lefthook` pre-commit | `git commit`   | every author, any tool | format, lint, types, related tests, the agent check, staged secrets |
| CI and the ruleset    | a pull request | every author, any tool | the full source gate, security scans, the title, no direct push     |
| This file             | session start  | every agent            | what neither of the two above can judge                             |

A rule goes in the highest layer that can hold it. No rule lives in a mechanism only one
agent has, such as a Claude Code hook or a Codex rule file, because the other agent and
every human would then work without it.

Neither mechanical layer sees everything: a secret read by a shell command outside a
commit, a hook switched off through the environment, and a hand-edited lockfile pass
both. Those rules hold as instructions, here. `changing-gates` has the details.

## Conventions

- Committed code, comments, configuration, documents and skills are in English. The one
  exception is the string values in `messages/*.json`, and a literal whose exact bytes
  are what a test or an example exercises; the prose around it stays English.
- A comment carries only what the code cannot: a non-obvious reason, a trap for the next
  edit, an outside constraint. Default to none. TSDoc on a published symbol is a
  contract and stays.
- Do what was asked and nothing more. Prefer editing a file to adding one. Report an
  improvement you spot outside the task instead of making it.

## Code Review Rules

Report what a gate cannot see, most serious first:

- a behavior change with no test that fails without it;
- a weakened gate, a new dependency or a wider workflow permission the description does
  not explain;
- a secret, request content or a provider's error text that reaches a log, an error
  message or a response;
- a contract change the description does not name;
- a screen that renders only its happy path, or a string not taken from a catalog;
- a rule written in two places, or in a place only one agent reads.

Do not report formatting, lint or type errors; the gates do.
