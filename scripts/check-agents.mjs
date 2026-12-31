#!/usr/bin/env node
// Check that the agent harness reads the same from every coding agent.
//
// AGENTS.md and `.agents/skills/` are the only authored instructions. Codex reads
// both natively; Claude Code reaches them through `CLAUDE.md`'s import and one
// symlink per skill under `.claude/skills/`. Nothing here may depend on a file
// outside this repository, or on a mechanism only one agent has, because the other
// agent would then work without that rule and nobody would see the gap.
//
// Run by hand or from a gate with `pnpm agents:check`. It reads files only, needs no
// installed dependency and no Git work tree, and never skips.
import { Buffer } from "node:buffer";
import console from "node:console";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  readlinkSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { parseJson, readKey, readString } from "./lib/json.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export const SKILLS_DIRECTORY = ".agents/skills";
export const LINKS_DIRECTORY = ".claude/skills";

/**
 * Ceiling for AGENTS.md, in bytes.
 *
 * Codex stops reading project instructions at 32 KiB by default, counting the
 * developer's own AGENTS.md and any nested one, and says nothing about the rest.
 * Half of that leaves room for theirs.
 */
export const AGENTS_BYTE_LIMIT = 16 * 1024;

/** Claude Code directories whose content no other agent would ever load. */
const HOST_ONLY_DIRECTORIES = ["agents", "commands", "hooks", "rules"];

/** Keys of `.claude/settings.json` that would hold a rule for one agent only. */
const HOST_ONLY_SETTINGS = ["hooks", "permissions"];

/** What a skill may not contain, and why. Skills are copied between repositories. */
const FORBIDDEN_IN_SKILLS = [
  {
    pattern: /(?<![\w./-])docs\//u,
    reason: "names a path under docs/, which differs per app",
  },
  {
    pattern: /~\/\.(?:agents|claude|codex)\b/u,
    reason: "names a file in a home directory, which a fresh clone does not have",
  },
  {
    pattern: /\bmcp__\w+/u,
    reason: "names a tool by the spelling of one agent",
  },
  {
    pattern: /\bsubagent_type\b/u,
    reason: "names a delegation parameter of one agent",
  },
];

/** A skill reference as this repository writes it: a backticked gerund phrase. */
const SKILL_REFERENCE = /`([a-z]+ing(?:-[a-z0-9]+)+)`/gu;

/**
 * One way in which the harness is wrong.
 *
 * @typedef {{ code: string, summary: string, expected: string, actual: string, next: string }} Finding
 */

/**
 * Read a file that may be absent, so a missing one becomes a finding, not a crash.
 *
 * @param {string} root - Repository root.
 * @param {string} relative - File relative to `root`.
 * @returns {string} The text, or the empty string when there is no such file.
 */
function readOrEmpty(root, relative) {
  const absolute = path.join(root, relative);
  return existsSync(absolute) ? readFileSync(absolute, "utf8") : "";
}

/**
 * List the regular files under a directory, relative to `root`, sorted.
 *
 * @param {string} root - Repository root.
 * @param {string} directory - Directory relative to `root`; may be absent.
 * @returns {string[]} Slash-separated paths. Symlinks are not followed.
 */
function listFiles(root, directory) {
  const absolute = path.join(root, directory);
  if (!existsSync(absolute)) {
    return [];
  }
  return readdirSync(absolute, { withFileTypes: true })
    .flatMap((entry) => {
      const relative = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        return listFiles(root, relative);
      }
      return entry.isFile() ? [relative] : [];
    })
    .sort();
}

/**
 * Name every authored skill.
 *
 * @param {string} root - Repository root.
 * @returns {string[]} Directory names under `.agents/skills/`, sorted.
 */
function listSkills(root) {
  const absolute = path.join(root, SKILLS_DIRECTORY);
  if (!existsSync(absolute)) {
    return [];
  }
  return readdirSync(absolute, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * Describe what stands at a path that should be a skill's symlink.
 *
 * @param {string} absolute - Path to inspect.
 * @returns {string} The link target, or a word for anything else.
 */
function describeEntry(absolute) {
  const stats = lstatSync(absolute, { throwIfNoEntry: false });
  if (stats === undefined) {
    return "nothing";
  }
  if (stats.isSymbolicLink()) {
    return `a symlink to ${readlinkSync(absolute)}`;
  }
  return stats.isDirectory() ? "a directory" : "a regular file";
}

/**
 * Check that `.claude/skills/` is one symlink per authored skill and nothing else.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} One finding per wrong, missing or extra entry.
 */
export function checkSkillLinks(root) {
  const skills = listSkills(root);
  const wrong = skills.flatMap((name) => {
    const link = `${LINKS_DIRECTORY}/${name}`;
    const target = `../../${SKILLS_DIRECTORY}/${name}`;
    const actual = describeEntry(path.join(root, link));
    return actual === `a symlink to ${target}`
      ? []
      : [
          {
            code: "ERR_AGENTS_LINK",
            summary: `${link} does not lead to the authored skill.`,
            expected: `a symlink to ${target}`,
            actual,
            next: `replace it with \`ln -s ${target} ${link}\`.`,
          },
        ];
  });
  const directory = path.join(root, LINKS_DIRECTORY);
  const extra = (existsSync(directory) ? readdirSync(directory) : [])
    .filter((name) => !skills.includes(name))
    .sort()
    .map((name) => ({
      code: "ERR_AGENTS_LINK",
      summary: `${LINKS_DIRECTORY}/${name} has no authored skill behind it.`,
      expected: `only links to a directory under ${SKILLS_DIRECTORY}/`,
      actual: describeEntry(path.join(directory, name)),
      next: `author the skill under ${SKILLS_DIRECTORY}/${name}/, or remove this entry.`,
    }));
  return [...wrong, ...extra];
}

/**
 * Check the two entry files: AGENTS.md fits, and CLAUDE.md only imports it.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} At most one finding per file.
 */
export function checkEntryFiles(root) {
  /** @type {Finding[]} */
  const findings = [];
  const size = Buffer.byteLength(readOrEmpty(root, "AGENTS.md"));
  if (size === 0) {
    findings.push({
      code: "ERR_AGENTS_ENTRY",
      summary: "AGENTS.md is missing or empty.",
      expected: "the instructions every agent reads first",
      actual: "no text",
      next: "restore AGENTS.md.",
    });
  }
  if (size > AGENTS_BYTE_LIMIT) {
    findings.push({
      code: "ERR_AGENTS_SIZE",
      summary: "AGENTS.md is too long to be sure every agent reads all of it.",
      expected: `at most ${String(AGENTS_BYTE_LIMIT)} bytes`,
      actual: `${String(size)} bytes`,
      next: "move what only one kind of change needs into the skill that owns it.",
    });
  }
  const claude = readOrEmpty(root, "CLAUDE.md");
  if (claude !== "@AGENTS.md\n") {
    findings.push({
      code: "ERR_AGENTS_ENTRY",
      summary: "CLAUDE.md is not exactly the import of AGENTS.md.",
      expected: "the single line `@AGENTS.md`",
      actual:
        claude === "" ? "no text" : `${String(claude.split("\n").length - 1)} lines`,
      next: "move the text into AGENTS.md or a skill, where every agent reads it.",
    });
  }
  return findings;
}

/**
 * Check that no rule sits in a mechanism only Claude Code has.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} One finding per directory or settings key.
 */
export function checkHostOnly(root) {
  const directories = HOST_ONLY_DIRECTORIES.filter((name) =>
    existsSync(path.join(root, ".claude", name)),
  ).map((name) => `.claude/${name}/`);
  const settingsPath = path.join(root, ".claude/settings.json");
  const settings = existsSync(settingsPath)
    ? parseJson(readFileSync(settingsPath, "utf8"))
    : undefined;
  const keys = HOST_ONLY_SETTINGS.filter(
    (key) => readKey(settings, key) !== undefined,
  ).map((key) => `"${key}" in .claude/settings.json`);
  return [...directories, ...keys].map((where) => ({
    code: "ERR_AGENTS_HOST_ONLY",
    summary: `${where} reaches Claude Code only.`,
    expected: "a rule every agent and every human meets",
    actual: where,
    next: "enforce it from a script that lefthook and CI call, or write it in AGENTS.md or a skill.",
  }));
}

/**
 * Check that each skill stands alone and names only skills that exist here.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} One finding per offending line.
 */
export function checkSkillContent(root) {
  const skills = listSkills(root);
  const skillFiles = listFiles(root, SKILLS_DIRECTORY).filter((file) =>
    /\.(?:md|mjs|sh|ya?ml)$/u.test(file),
  );
  return ["AGENTS.md", ...skillFiles].flatMap((file) =>
    readOrEmpty(root, file)
      .split("\n")
      .flatMap((line, index) => {
        const where = `${file}:${String(index + 1)}`;
        const forbidden = file === "AGENTS.md" ? [] : FORBIDDEN_IN_SKILLS;
        const content = forbidden.flatMap(({ pattern, reason }) => {
          const match = pattern.exec(line);
          return match === null
            ? []
            : [
                {
                  code: "ERR_AGENTS_SKILL_CONTENT",
                  summary: `${where} ${reason}.`,
                  expected:
                    "a skill that reads the same in any repository and any agent",
                  actual: match[0],
                  next: "say it through AGENTS.md's document table, or in agent-neutral words.",
                },
              ];
        });
        const unknown = [...line.matchAll(SKILL_REFERENCE)].flatMap((match) =>
          match[1] === undefined || skills.includes(match[1])
            ? []
            : [
                {
                  code: "ERR_AGENTS_UNKNOWN_SKILL",
                  summary: `${where} sends a reader to a skill this repository does not have.`,
                  expected: `a directory under ${SKILLS_DIRECTORY}/`,
                  actual: match[1],
                  next: "name a skill that exists, or write the needed step down here.",
                },
              ],
        );
        return [...content, ...unknown];
      }),
  );
}

/**
 * Blank out fenced and inline code, which may show a link without being one.
 *
 * @param {string} markdown - Document text.
 * @returns {string} The same text with code removed.
 */
function withoutCode(markdown) {
  return markdown
    .replace(/^( *)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[^\n]*$/gmu, "")
    .replace(/`[^`\n]*`/gu, "");
}

/**
 * Collect the anchors GitHub gives a document's headings.
 *
 * @param {string} markdown - Document text.
 * @returns {Set<string>} Anchor names, without the `#`.
 */
function headingAnchors(markdown) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  const headings = markdown
    .replace(/^( *)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[^\n]*$/gmu, "")
    .matchAll(/^#{1,6} +(.+?) *#*$/gmu);
  return new Set(
    [...headings].map((match) => {
      const slug = (match[1] ?? "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .replace(/\s/gu, "-");
      const count = seen.get(slug) ?? 0;
      seen.set(slug, count + 1);
      return count === 0 ? slug : `${slug}-${String(count)}`;
    }),
  );
}

/**
 * Check that every relative Markdown link resolves, and that a skill links only
 * inside the skill tree.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} One finding per broken link.
 */
export function checkLinks(root) {
  const topLevel = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name);
  const nested = [SKILLS_DIRECTORY, "docs", ".github"].flatMap((directory) =>
    listFiles(root, directory).filter((file) => file.endsWith(".md")),
  );
  return [...topLevel, ...nested].flatMap((file) => {
    const text = readFileSync(path.join(root, file), "utf8");
    return [...withoutCode(text).matchAll(/\]\(([^()\s]+)\)/gu)].flatMap((match) => {
      const link = match[1] ?? "";
      if (/^[a-z][a-z+.-]*:/iu.test(link)) {
        return [];
      }
      const [target = "", anchor] = link.split("#");
      const resolved =
        target === ""
          ? file
          : path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
      const problem = describeLinkProblem(root, file, resolved, anchor);
      return problem === null
        ? []
        : [
            {
              code: "ERR_AGENTS_BROKEN_LINK",
              summary: `${file} has a link that does not hold.`,
              expected: "a file and heading in this repository",
              actual: `${link} (${problem})`,
              next: "correct the link, or remove it.",
            },
          ];
    });
  });
}

/**
 * Say what is wrong with one resolved link.
 *
 * @param {string} root - Repository root.
 * @param {string} file - Document holding the link.
 * @param {string} resolved - Link target, relative to `root`.
 * @param {string | undefined} anchor - Fragment after `#`, when there is one.
 * @returns {string | null} The problem, or null when the link holds.
 */
function describeLinkProblem(root, file, resolved, anchor) {
  if (resolved === ".." || resolved.startsWith("../")) {
    return "leaves the repository";
  }
  if (
    file.startsWith(`${SKILLS_DIRECTORY}/`) &&
    !resolved.startsWith(`${SKILLS_DIRECTORY}/`)
  ) {
    return "leaves the skill tree, so copying the skills breaks it";
  }
  const absolute = path.join(root, resolved);
  if (!existsSync(absolute)) {
    return "no such file";
  }
  if (
    anchor !== undefined &&
    resolved.endsWith(".md") &&
    !headingAnchors(readFileSync(absolute, "utf8")).has(anchor)
  ) {
    return "no such heading";
  }
  return null;
}

/**
 * Read the MCP servers out of `.codex/config.toml`.
 *
 * @remarks
 * Understands only what this file is allowed to hold: `[mcp_servers.<name>]` tables
 * whose values are strings or string arrays, a subset TOML and JSON spell alike. Any
 * other line is returned as unsupported, which is also the rule that keeps a model, a
 * sandbox mode or an approval policy out of the committed file.
 *
 * @param {string} toml - File content.
 * @returns {{ servers: Record<string, Record<string, unknown>>, unsupported: string[] }}
 * The servers by name, and every line outside the subset.
 */
export function parseCodexServers(toml) {
  /** @type {Record<string, Record<string, unknown>>} */
  const servers = {};
  /** @type {string[]} */
  const unsupported = [];
  /** @type {Record<string, unknown> | undefined} */
  let current;
  for (const raw of toml.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    const table = /^\[mcp_servers\.([\w-]+)\]$/u.exec(line);
    const entry = /^(command|args|url)\s*=\s*(".*"|\[.*\])$/u.exec(line);
    if (table?.[1] !== undefined) {
      current = {};
      servers[table[1]] = current;
    } else if (
      current !== undefined &&
      entry?.[1] !== undefined &&
      entry[2] !== undefined
    ) {
      try {
        current[entry[1]] = parseJson(entry[2]);
      } catch {
        unsupported.push(line);
      }
    } else {
      unsupported.push(line);
    }
  }
  return { servers, unsupported };
}

/**
 * Reduce a server entry to what decides which program runs or which URL is called.
 *
 * @param {unknown} server - Entry from either file.
 * @returns {string} A comparable command line, or `(not configured)`.
 */
function commandLine(server) {
  const command = readString(server, "command") ?? readString(server, "url");
  const args = readKey(server, "args");
  return command === undefined
    ? "(not configured)"
    : [command, ...(Array.isArray(args) ? args.map(String) : [])].join(" ");
}

/**
 * Check that both agents start the same MCP servers, each at an exact version.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} One finding per server or line that disagrees.
 */
export function checkMcpServers(root) {
  const servers = readKey(
    parseJson(readOrEmpty(root, ".mcp.json") || "{}"),
    "mcpServers",
  );
  const claude = typeof servers === "object" && servers !== null ? servers : {};
  const codex = parseCodexServers(readOrEmpty(root, ".codex/config.toml"));
  const unsupported = codex.unsupported.map((line) => ({
    code: "ERR_AGENTS_MCP",
    summary: ".codex/config.toml holds more than MCP servers.",
    expected: "only [mcp_servers.<name>] tables with string and string-array values",
    actual: line,
    next: "keep model, sandbox and approval choices in your own Codex configuration.",
  }));
  const names = [
    ...new Set([...Object.keys(claude), ...Object.keys(codex.servers)]),
  ].sort();
  const mismatched = names.flatMap((name) => {
    const left = commandLine(readKey(claude, name));
    const right = commandLine(codex.servers[name]);
    if (left !== right) {
      return [
        {
          code: "ERR_AGENTS_MCP",
          summary: `The MCP server ${name} differs between the two agents.`,
          expected: `.mcp.json: ${left}`,
          actual: `.codex/config.toml: ${right}`,
          next: "write the same command and arguments in both files.",
        },
      ];
    }
    return left.includes(" dlx ") && !/@\d+\.\d+\.\d+(?:[\w.-]*)?(?: |$)/u.test(left)
      ? [
          {
            code: "ERR_AGENTS_MCP",
            summary: `The MCP server ${name} is not pinned.`,
            expected: "an exact package@x.y.z, since no lockfile covers it",
            actual: left,
            next: "pin the version in .mcp.json and .codex/config.toml.",
          },
        ]
      : [];
  });
  return [...unsupported, ...mismatched];
}

/**
 * Run every check.
 *
 * @param {string} root - Repository root.
 * @returns {Finding[]} Everything wrong, in a stable order.
 */
export function checkAgents(root) {
  return [
    ...checkSkillLinks(root),
    ...checkEntryFiles(root),
    ...checkHostOnly(root),
    ...checkSkillContent(root),
    ...checkLinks(root),
    ...checkMcpServers(root),
  ];
}

/**
 * Report every finding on stderr.
 *
 * @param {string} [root] - Repository root; the tests pass a fixture.
 * @returns {number} Process exit code.
 */
export function main(root = ROOT) {
  const findings = checkAgents(root);
  for (const { code, summary, expected, actual, next } of findings) {
    console.error(
      `${code}: ${summary}\nExpected: ${expected}\nActual: ${actual}\nNext: ${next}\n`,
    );
  }
  return findings.length === 0 ? 0 : 1;
}

if (import.meta.main) {
  process.exitCode = main();
}
