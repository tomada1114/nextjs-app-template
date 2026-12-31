---
name: authoring-skills
description: >
  Covers how a skill in this repository is authored under .agents/skills/, linked from
  .claude/skills/ by one symlink, and checked so that a malformed SKILL.md does not
  silently fail to load. Use when adding, renaming, editing or removing a SKILL.md, when
  pnpm agents:check or tests/skills-frontmatter.test.ts fails, when deciding whether new
  material belongs in AGENTS.md, a document or a skill, or when a skill never fires in
  Codex or Claude Code.
---

# Authoring Skills

**Owns:** how a skill in this repository is written, linked, and kept from silently
failing to load. **Does not own:** the content of any single skill; the contract for a
script (`writing-repo-scripts`); which document a fact belongs in (`updating-docs`).

## One authored tree, one symlink per skill

- Author every skill once, under `.agents/skills/<name>/`. Codex reads that directory
  itself ([Codex skills](https://learn.chatgpt.com/docs/build-skills), checked
  2026-12-30).
- Claude Code reads `.claude/skills/`, and follows an entry that is a symlink to a
  skill's directory ([Claude Code skills](https://code.claude.com/docs/en/skills),
  checked 2026-12-30). So each skill has one relative symlink there and nothing else:

  ```bash
  ln -s ../../.agents/skills/<name> .claude/skills/<name>
  ```

- Edit the file under `.agents/skills/`. Some editing tools refuse to write through a
  symlink, and a tool that replaces the link with a file has split the skill in two.
- Adding, renaming or removing a skill therefore touches three places in one commit: the
  directory, its symlink, and its row in AGENTS.md's Skills table.

Enforced by: `pnpm agents:check` (`scripts/check-agents.mjs`) for the links, and
`tests/skills-frontmatter.test.ts` for the table.

On Windows, Git writes a symlink as a small text file unless `core.symlinks` is on; the
check reports that as "a regular file".

## Layout

- Exactly one directory level: `.agents/skills/<name>/SKILL.md`, plus optional
  `references/`, `scripts/` or `assets/` beside it. No category folders.
- No other file below a skill is named `SKILL.md`; an agent would register it as a
  second skill. Name a reference file for its content.

## The name carries weight

`name` is the directory name: a verb in `-ing` form and its object, in kebab case. Make
it say the task on its own. Codex lists skills by name and location only and shows the
description later (since codex-cli 0.176.0; Codex skills page above), so the name and
the row in AGENTS.md's table are what it chooses by. Two skills an agent could confuse
by name are one skill.

## Frontmatter

Exactly two keys, `name` and `description`; no `paths`, no `globs`, no key only one
agent reads. A trigger that works in one agent alone makes the other one miss the skill.

- The description says which situation should load the skill: file paths, commands,
  error strings, decisions. It does not summarize the procedure.
- English only, and capped in length.

Enforced by: `tests/skills-frontmatter.test.ts`, which owns the numbers.

## A skill stands alone

A skill is copied to other repositories as it is, so its text has to hold there.

- It holds how one kind of work is done, not what this application decided. A fact about
  this application goes in its documents; say what kind of document, and let AGENTS.md's
  "Where to write what" table say where. A path under the documents directory in a skill
  fails the check.
- It names only skills that exist in this repository, and nothing in a home directory.
  Someone else's clone and a cloud environment have neither your personal skills nor
  your plugins. If a step needs one, write the step down here.
- It says what to do, not which agent feature to use: "run it in the background and wait
  for the report", not the name of one agent's tool or parameter.
- It chooses no model and no effort level for the reader.

Enforced by: `pnpm agents:check`.

## When a new skill is warranted

Add a skill for work that recurs and needs a procedure, not for a fact stated once.
Extend an existing skill when the material is a variant of what it covers.

On a surface someone else documents (Next.js, React, Tailwind, shadcn/ui, next-intl,
Vitest, pnpm, GitHub Actions), a skill holds only the choices made here, their reasons,
and the traps met here. General knowledge stays in the official documentation, linked.

**External claims.** A version, a default, a limit or a policy of an external tool
carries `(<URL>, checked YYYY-MM-DD)`, and the author opened that page on that date. An
observed fact says so: "observed with `<command>`, YYYY-MM-DD". Drop a claim that is
neither.

**One home per rule.** A rule in two places drifts apart. Do not write down what a
config enforces; name the gate in one line (`Enforced by: <file>`) and spend the words
on the judgment the config cannot express. A prohibition an agent needs while it is busy
with something else belongs in AGENTS.md, which every agent reads.

## Structure

- Open with two lines: `**Owns:**` and `**Does not own:**`, naming the sibling that owns
  each neighbouring subject.
- Refer to a sibling by name, never by path: `**REQUIRED:** <skill>` when the work
  cannot be finished without it, `**BACKGROUND:** <skill>` when it only explains why.
- Aim for 150 body lines in `SKILL.md`. Move detail that only one branch of the work
  needs into `references/<topic>.md`, linked with a relative path one level deep.
- When an example uses code that an app may delete, state the rule in one sentence and
  give the example in the next. Whoever removes that code can then delete the example
  and keep a rule that still reads. **BACKGROUND:** `starting-an-app`.

## A script inside a skill

A `.mjs` under `.agents/skills/<name>/scripts/` is linted and type-checked like
`scripts/**`, but no coverage floor counts it. Keep it a thin command and put branching
logic in `scripts/lib/`. **REQUIRED:** `writing-repo-scripts`.

## Before committing

```bash
pnpm fix
pnpm agents:check
pnpm exec vitest run tests/skills-frontmatter.test.ts
```
