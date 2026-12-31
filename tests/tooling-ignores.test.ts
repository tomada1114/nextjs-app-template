import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";
import { getFileInfo } from "prettier";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import vitestConfig from "../vitest.config.js";

// The skills are authored under `.agents/skills/`, and `.claude/skills/` holds
// one symlink to each. Every tool must therefore see the real files and leave
// the links alone, or it reports the same finding twice. What must not come
// back is the opposite ignore: a skill file that is checked nowhere drifts
// unlinted and unformatted with CI green.
//
// Both tools are asked through their own APIs rather than by spawning their
// CLIs. A subprocess reports "ignored" and "could not run at all" with the same
// exit code, so an exit-status assertion passes on a run where the tool never
// started — which is what the minimum-Node CI leg does to a nested `pnpm exec`.
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const source = ".agents/skills/merging-dependency-prs";
const linked = ".claude/skills/merging-dependency-prs";
const fixtures = "tests/fixtures/";

type RuleSetting = number | readonly [number, ...unknown[]];

interface EffectiveConfig {
  rules?: Record<string, RuleSetting | undefined>;
}

function ruleSeverity(setting: RuleSetting | undefined): number | undefined {
  return typeof setting === "number" ? setting : setting?.[0];
}

const eslint = new ESLint({ cwd: repoRoot });

function readKey(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

it("pins the effective React lint version to the declared runtime version", async () => {
  const manifest: unknown = JSON.parse(
    readFileSync(path.join(repoRoot, "package.json"), "utf8"),
  );
  const declared = readKey(readKey(manifest, "dependencies"), "react");
  if (typeof declared !== "string") {
    throw new TypeError("React must be declared.");
  }
  const majorMinor = /^\D*(\d+\.\d+)/.exec(declared)?.[1];
  expect(majorMinor).toBeDefined();
  const config: unknown = await eslint.calculateConfigForFile(
    path.join(repoRoot, "src/app/[locale]/page.tsx"),
  );
  expect(readKey(readKey(readKey(config, "settings"), "react"), "version")).toBe(
    majorMinor,
  );
});

/** The `exclude` list of vitest.config.ts's `unit` project. */
function unitProjectExclude(): readonly string[] {
  const projects = readKey(readKey(vitestConfig, "test"), "projects");
  // The `every` predicate is what narrows `Array.isArray`'s `any[]`.
  if (
    !Array.isArray(projects) ||
    !projects.every(
      (entry): entry is Record<string, unknown> =>
        typeof entry === "object" && entry !== null,
    )
  ) {
    throw new TypeError("vitest.config.ts must declare test.projects");
  }
  const unit = projects.find(
    (project) => readKey(readKey(project, "test"), "name") === "unit",
  );
  const exclude = readKey(readKey(unit, "test"), "exclude");
  if (
    !Array.isArray(exclude) ||
    !exclude.every((entry): entry is string => typeof entry === "string")
  ) {
    throw new TypeError("the unit project's exclude must be an array of strings");
  }
  return exclude;
}

function ignoredByEslint(relative: string): Promise<boolean> {
  return eslint.isPathIgnored(path.join(repoRoot, relative));
}

async function ignoredByPrettier(relative: string): Promise<boolean> {
  const info = await getFileInfo(path.join(repoRoot, relative), {
    ignorePath: path.join(repoRoot, ".prettierignore"),
  });
  return info.ignored;
}

describe("the .claude/skills ignore entry in eslint.config.mjs", () => {
  // Every path here is `.mjs` on purpose. ESLint answers `isPathIgnored: true`
  // for anything no flat-config entry matches, so a `.md` or `.py` probe comes
  // back ignored whether or not the ignore list mentions it — see the last case
  // in this block, which pins that behavior so the trap stays visible.
  it.each([
    ["a file directly under the source directory", ".agents/skills/loose-file.mjs"],
    ["a file in a source skill directory", `${source}/scripts/survey-prs.mjs`],
    ["a nested file in a source skill", `${source}/lib/nested/helper.mjs`],
  ])("lints %s", async (_label, relative) => {
    expect(await ignoredByEslint(relative)).toBe(false);
  });

  it.each([
    ["a file reached through a link", `${linked}/scripts/survey-prs.mjs`],
    ["a nested file reached through a link", `${linked}/lib/nested/helper.mjs`],
  ])("ignores %s", async (_label, relative) => {
    expect(await ignoredByEslint(relative)).toBe(true);
  });

  it("reports any path it has no configuration for as ignored", async () => {
    // Why the cases above are restricted to `.mjs`: this file is under the
    // linted source tree and would still answer `true` on an empty ignore list.
    await expect(ignoredByEslint(`${source}/SKILL.md`)).resolves.toBe(true);
  });
});

// Terminal output is the product of repository automation: a `.mjs` under
// `scripts/` or inside a skill *is* a command, and printing is what it does.
// Nothing under `src/` is, so a module there still cannot print as a side
// effect of being imported — including the App Router entry points, which the
// framework imports on every render.
describe("the automation-only no-console boundary in eslint.config.mjs", () => {
  it.each([
    ["a repository automation script", "scripts/clean.mjs", 0],
    ["an automation script inside a skill", `${source}/scripts/survey-prs.mjs`, 0],
    ["an App Router page", "src/app/[locale]/page.tsx", 2],
    ["an App Router layout", "src/app/[locale]/layout.tsx", 2],
  ])("sets no-console to %s for %s", async (_label, relative, expected) => {
    const config = (await eslint.calculateConfigForFile(
      path.join(repoRoot, relative),
    )) as EffectiveConfig;
    const setting = config.rules?.["no-console"];
    expect(ruleSeverity(setting)).toBe(expected);
  });
});

describe("the .claude/skills entry in .prettierignore", () => {
  // Prettier's `ignored` reflects the ignore file alone — whether it knows a
  // parser for the extension is a separate field — so any path discriminates.
  it.each([
    ["a file directly under the source directory", ".agents/skills/loose-file.mjs"],
    ["a Markdown file in a source skill", `${source}/SKILL.md`],
    ["a nested reference in a source skill", `${source}/references/failure-modes.md`],
  ])("formats %s", async (_label, relative) => {
    expect(await ignoredByPrettier(relative)).toBe(false);
  });

  it.each([
    ["a skill's link itself", linked],
    ["a file reached through a link", `${linked}/SKILL.md`],
  ])("ignores %s", async (_label, relative) => {
    expect(await ignoredByPrettier(relative)).toBe(true);
  });

  it("ignores the invalid JSON fixture", async () => {
    expect(await ignoredByPrettier(`${fixtures}broken.json`)).toBe(true);
  });
});

/**
 * Pull the quoted entries out of `typos.toml`'s `[files].extend-exclude`
 * array. Not a general TOML parser — the array is a flat list of quoted
 * strings, same shape as `scripts/lib/labels-manifest.mjs`'s hand-rolled
 * scanner for `.github/labels.yml`, for the same reason: a dependency is a
 * bigger cost than a few lines of line scanning for a fixed, small shape.
 */
function typosExtendExclude(): string[] {
  const text = readFileSync(path.join(repoRoot, "typos.toml"), "utf8");
  const match = /extend-exclude\s*=\s*\[([\s\S]*?)\]/.exec(text);
  const body = match?.[1] ?? "";
  return [...body.matchAll(/"([^"]+)"/g)].map((entry) => entry[1] ?? "");
}

describe("the generated/ignored tree stays consistent across tooling", () => {
  // Build/test output nobody commits: .gitignore keeps it out of git
  // entirely, so there is nothing in it for ESLint, Prettier, or typos to
  // usefully check either.
  const BUILD_OUTPUT = ["dist/", ".next/", "coverage/"];

  // The opposite case: the links under `.claude/skills/` are committed, so the
  // directory must not be in .gitignore, while every tool still skips it.
  const SKILL_LINKS = ".claude/skills/";

  const gitignoreLines = readFileSync(path.join(repoRoot, ".gitignore"), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  const typosExclude = typosExtendExclude();

  it.each(BUILD_OUTPUT)(
    "%s is ignored by git, ESLint, Prettier, and typos alike",
    async (entry) => {
      expect(gitignoreLines).toContain(entry);
      expect(await ignoredByEslint(`${entry}probe.mjs`)).toBe(true);
      expect(await ignoredByPrettier(`${entry}probe.mjs`)).toBe(true);
      expect(typosExclude).toContain(entry);
    },
  );

  it("commits the skill links and keeps typos off them", () => {
    expect(gitignoreLines).not.toContain(SKILL_LINKS);
    expect(typosExclude).toContain(SKILL_LINKS);
  });

  it("excludes test fixtures from typos", () => {
    expect(typosExclude).toContain(fixtures);
  });

  // A file lands there because it is malformed, deliberately failing, or
  // written for another toolchain. All five tools are asserted together so they
  // cannot drift apart.
  describe("tests/fixtures/ is data under test for every tool", () => {
    it("is not linted by ESLint", async () => {
      expect(await ignoredByEslint(`${fixtures}project/src/leaky.ts`)).toBe(true);
    });

    it("is not formatted by Prettier", async () => {
      expect(await ignoredByPrettier(`${fixtures}project/src/leaky.ts`)).toBe(true);
    });

    it("is not type-checked by TypeScript, while the rest of tests/ still is", () => {
      const workspace = mkdtempSync(path.join(tmpdir(), "tsconfig-fixtures-glob-"));
      try {
        mkdirSync(path.join(workspace, "tests/fixtures/project"), { recursive: true });
        writeFileSync(
          path.join(workspace, "tests/fixtures/project/broken.ts"),
          "export const wrong: number = 'not a number';\n",
        );
        writeFileSync(path.join(workspace, "tests/real.test.ts"), "export {};\n");

        const parsed = ts.parseJsonConfigFileContent(
          { include: ["tests"], exclude: excludeSpec() },
          ts.sys,
          workspace,
        );
        const found = new Set(
          parsed.fileNames.map((file) =>
            path.relative(workspace, file).replace(/\\/g, "/"),
          ),
        );

        expect(found.has("tests/fixtures/project/broken.ts")).toBe(false);
        expect(found.has("tests/real.test.ts")).toBe(true);
      } finally {
        rmSync(workspace, { recursive: true, force: true });
      }
    });

    it("is not collected as a test by the unit Vitest project", () => {
      expect(unitProjectExclude()).toContain(`${fixtures}**`);
    });
  });

  it("dropped the stale .rehearsal/ entry now that publish-rehearsal.mjs is gone", () => {
    expect(gitignoreLines).not.toContain(".rehearsal/");
  });
});

const configFile = ts.readConfigFile(path.join(repoRoot, "tsconfig.json"), (file) =>
  ts.sys.readFile(file),
);

function excludeSpec(): readonly string[] {
  const config: unknown = configFile.config;
  const exclude =
    typeof config === "object" && config !== null && "exclude" in config
      ? config.exclude
      : undefined;
  if (
    !Array.isArray(exclude) ||
    !exclude.every((entry): entry is string => typeof entry === "string")
  ) {
    throw new TypeError("tsconfig.json's exclude must be an array of strings");
  }
  return exclude;
}

describe("the skill scripts in tsconfig.json", () => {
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, repoRoot);
  const resolved = new Set(
    parsed.fileNames.map((file) => path.relative(repoRoot, file).replace(/\\/g, "/")),
  );

  it("type-checks a skill's script once, at its authored path", () => {
    expect(resolved.has(`${source}/scripts/survey-prs.mjs`)).toBe(true);
    expect(resolved.has(`${linked}/scripts/survey-prs.mjs`)).toBe(false);
  });
});
