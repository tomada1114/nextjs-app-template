import consoleModule from "node:console";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AGENTS_BYTE_LIMIT, checkAgents, main } from "../scripts/check-agents.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const SKILL = ".agents/skills/writing-things/SKILL.md";
const LINK = ".claude/skills/writing-things";

let root = "";

function write(relative: string, text: string): void {
  const absolute = path.join(root, relative);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, text);
}

function remove(relative: string): void {
  rmSync(path.join(root, relative), { recursive: true });
}

function mcpJson(version: string): string {
  const devtools = { command: "pnpm", args: ["dlx", `devtools@${version}`] };
  return JSON.stringify({ mcpServers: { devtools } });
}

function codexToml(version: string): string {
  return `# Same servers as .mcp.json.
[mcp_servers.devtools]
command = "pnpm"
args = ["dlx", "devtools@${version}"]
`;
}

/** What went wrong in the fixture, as `CODE actual` lines. */
function problems(): string[] {
  return checkAgents(root).map(({ code, actual }) => `${code} ${actual}`);
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "check-agents-"));
  write("AGENTS.md", "# Guide\n\nLoad `writing-things`. See [docs](docs/README.md).\n");
  write("CLAUDE.md", "@AGENTS.md\n");
  write("docs/README.md", "# Documents\n");
  write(
    SKILL,
    "# Things\n\nSee [the details](references/details.md#the-second-one).\n",
  );
  write(
    ".agents/skills/writing-things/references/details.md",
    "# Details\n\n## The `second` one\n",
  );
  write(".mcp.json", mcpJson("1.2.3"));
  write(".codex/config.toml", codexToml("1.2.3"));
  mkdirSync(path.join(root, ".claude/skills"), { recursive: true });
  symlinkSync("../../.agents/skills/writing-things", path.join(root, LINK));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe("checkAgents", () => {
  it("finds nothing wrong with this repository", () => {
    expect(checkAgents(repoRoot)).toStrictEqual([]);
  });

  it("finds nothing wrong with a complete fixture", () => {
    expect(problems()).toStrictEqual([]);
  });
});

describe("a skill's link", () => {
  it("has to exist", () => {
    remove(LINK);

    expect(problems()).toStrictEqual(["ERR_AGENTS_LINK nothing"]);
  });

  it("has to be relative, so it works in every clone", () => {
    const absolute = path.join(root, ".agents/skills/writing-things");
    remove(LINK);
    symlinkSync(absolute, path.join(root, LINK));

    expect(problems()).toStrictEqual([`ERR_AGENTS_LINK a symlink to ${absolute}`]);
  });

  it("is not a copy", () => {
    remove(LINK);
    write(`${LINK}/SKILL.md`, "# Things\n");

    expect(problems()).toStrictEqual(["ERR_AGENTS_LINK a directory"]);
  });

  it("has an authored skill behind it", () => {
    write(".claude/skills/loose.md", "# Loose\n");

    expect(problems()).toStrictEqual(["ERR_AGENTS_LINK a regular file"]);
  });
});

describe("the entry files", () => {
  it("accepts AGENTS.md at the limit and refuses one byte more", () => {
    write("AGENTS.md", "x".repeat(AGENTS_BYTE_LIMIT));
    expect(problems()).toStrictEqual([]);

    write("AGENTS.md", "x".repeat(AGENTS_BYTE_LIMIT + 1));
    expect(problems()).toStrictEqual([
      `ERR_AGENTS_SIZE ${String(AGENTS_BYTE_LIMIT + 1)} bytes`,
    ]);
  });

  it("counts bytes, not characters", () => {
    write("AGENTS.md", "あ".repeat(AGENTS_BYTE_LIMIT / 2));

    expect(problems()).toStrictEqual([
      `ERR_AGENTS_SIZE ${String((AGENTS_BYTE_LIMIT / 2) * 3)} bytes`,
    ]);
  });

  it("refuses a CLAUDE.md that says more than the import", () => {
    write("CLAUDE.md", "@AGENTS.md\n\nOnly Claude Code reads this.\n");

    expect(problems()).toStrictEqual(["ERR_AGENTS_ENTRY 3 lines"]);
  });

  it("reports missing entry files instead of crashing", () => {
    remove("AGENTS.md");
    remove("CLAUDE.md");

    expect(problems()).toStrictEqual([
      "ERR_AGENTS_ENTRY no text",
      "ERR_AGENTS_ENTRY no text",
    ]);
  });
});

describe("a rule only one agent would read", () => {
  it.each(["agents", "commands", "hooks", "rules"])(
    "is refused in .claude/%s",
    (name) => {
      write(`.claude/${name}/a.md`, "Do this.\n");

      expect(problems()).toStrictEqual([`ERR_AGENTS_HOST_ONLY .claude/${name}/`]);
    },
  );

  it("is refused in the shared settings, which may still declare plugins", () => {
    write(".claude/settings.json", JSON.stringify({ enabledPlugins: {} }));
    expect(problems()).toStrictEqual([]);

    write(".claude/settings.json", JSON.stringify({ hooks: {}, permissions: {} }));
    expect(problems()).toStrictEqual([
      'ERR_AGENTS_HOST_ONLY "hooks" in .claude/settings.json',
      'ERR_AGENTS_HOST_ONLY "permissions" in .claude/settings.json',
    ]);
  });
});

describe("a skill's content", () => {
  it.each([
    ["a path under docs/", "Read `docs/design.md` first.", "docs/"],
    ["a file in a home directory", "Load ~/.claude/skills/x.", "~/.claude"],
    ["one agent's tool name", "Call mcp__chrome__click.", "mcp__chrome__click"],
    ["one agent's parameter", "Set subagent_type.", "subagent_type"],
  ])("may not name %s", (_label, line, actual) => {
    write(SKILL, `# Things\n\n${line}\n`);

    expect(problems()).toStrictEqual([`ERR_AGENTS_SKILL_CONTENT ${actual}`]);
  });

  it("may name a URL whose path holds docs/", () => {
    write(SKILL, "See <https://example.com/docs/app>.\n");

    expect(problems()).toStrictEqual([]);
  });

  it.each(["AGENTS.md", SKILL])(
    "may not send a reader of %s to a missing skill",
    (file) => {
      write(file, "Load `shipping-things`.\n");

      expect(problems()).toStrictEqual(["ERR_AGENTS_UNKNOWN_SKILL shipping-things"]);
    },
  );
});

describe("a document link", () => {
  it.each([
    ["a missing file", "docs/README.md", "gone.md", "no such file"],
    ["a missing heading", "docs/README.md", "#gone", "no such heading"],
    [
      "a path outside the repository",
      "docs/README.md",
      "../../x.md",
      "leaves the repository",
    ],
    [
      "a skill's link out of the skill tree",
      SKILL,
      "../../../AGENTS.md",
      "leaves the skill tree, so copying the skills breaks it",
    ],
  ])("may not lead to %s", (_label, file, link, problem) => {
    write(file, `# Page\n\n[there](${link})\n`);

    expect(problems()).toStrictEqual([`ERR_AGENTS_BROKEN_LINK ${link} (${problem})`]);
  });

  it("is not looked for in code, and an outside URL is not followed", () => {
    write(
      "docs/README.md",
      "# Page\n\n`[a](gone.md)` [b](https://example.com/x)\n\n```md\n[c](gone.md)\n```\n",
    );

    expect(problems()).toStrictEqual([]);
  });

  it("reaches the second of two equal headings by its numbered anchor", () => {
    write("docs/README.md", "# Same\n\n# Same\n\n[a](#same) [b](#same-1)\n");

    expect(problems()).toStrictEqual([]);
  });
});

describe("the MCP servers", () => {
  it("have to be the same for both agents", () => {
    write(".codex/config.toml", codexToml("1.2.4"));

    expect(problems()).toStrictEqual([
      "ERR_AGENTS_MCP .codex/config.toml: pnpm dlx devtools@1.2.4",
    ]);
  });

  it.each([
    [".codex/config.toml", ".codex/config.toml: (not configured)"],
    [".mcp.json", ".codex/config.toml: pnpm dlx devtools@1.2.3"],
  ])("are reported when %s is missing", (file, actual) => {
    remove(file);

    expect(problems()).toStrictEqual([`ERR_AGENTS_MCP ${actual}`]);
  });

  it("are compared by URL when they are remote", () => {
    write(
      ".mcp.json",
      JSON.stringify({ mcpServers: { remote: { url: "https://a.example/mcp" } } }),
    );
    write(
      ".codex/config.toml",
      '[mcp_servers.remote]\nurl = "https://b.example/mcp"\n',
    );

    expect(problems()).toStrictEqual([
      "ERR_AGENTS_MCP .codex/config.toml: https://b.example/mcp",
    ]);
  });

  it.each(["latest", "^1.2.3", "1.2"])("have to be pinned, not at %s", (version) => {
    write(".mcp.json", mcpJson(version));
    write(".codex/config.toml", codexToml(version));

    expect(problems()).toStrictEqual([`ERR_AGENTS_MCP pnpm dlx devtools@${version}`]);
  });

  it.each(['model = "x"', "[sandbox]", "args = [unquoted]"])(
    "are all .codex/config.toml may hold, so %s is refused",
    (line) => {
      write(".codex/config.toml", `${codexToml("1.2.3")}${line}\n`);

      expect(problems()).toContain(`ERR_AGENTS_MCP ${line}`);
    },
  );
});

describe("main", () => {
  it("returns 0 and prints nothing for a sound repository", () => {
    const error = vi.spyOn(consoleModule, "error").mockImplementation(() => undefined);

    expect(main(root)).toBe(0);
    expect(error).not.toHaveBeenCalled();
  });

  it("returns 1 and prints each finding with its next step", () => {
    const error = vi.spyOn(consoleModule, "error").mockImplementation(() => undefined);
    remove(LINK);

    expect(main(root)).toBe(1);
    expect(error).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^ERR_AGENTS_LINK: .+\nExpected: .+\nActual: .+\nNext: .+\n$/,
      ),
    );
  });
});
