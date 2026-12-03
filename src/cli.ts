#!/usr/bin/env node
/**
 * Command line entry point.
 *
 * `skillforge` is both an MCP server launcher and an authoring tool, because the
 * two jobs share one registry implementation. Nothing here imports the CLI, so
 * `dist/index.js` stays a clean stdio server binary.
 */
import { Command } from "commander";
import { promises as fs } from "node:fs";
import path from "node:path";
import { loadConfig, describeConfig } from "./config.js";
import { SkillRegistry } from "./core/registry.js";
import { buildFrontmatter } from "./core/frontmatter.js";
import { formatReport, validateSkillDirs } from "./core/validator.js";
import { createSkillForge } from "./server.js";
import { startStdio } from "./transports/stdio.js";
import { startHttp } from "./transports/http.js";
import { setLogLevel } from "./utils/logger.js";
import { renderTable, oneLine } from "./utils/text.js";
import { SERVER_NAME, SERVER_VERSION } from "./version.js";
import type { LogLevel } from "./core/types.js";

const program = new Command();

program
  .name("skillforge")
  .description("Agent Skills registry with an MCP server, CLI and validator.")
  .version(SERVER_VERSION, "-v, --version", "print version");

function resolveRoots(values: string[] | undefined) {
  return values && values.length ? values : undefined;
}

program
  .command("serve", { isDefault: true })
  .description("Run the MCP server (stdio by default, HTTP with --http)")
  .option("--http", "serve over Streamable HTTP instead of stdio")
  .option("-p, --port <port>", "HTTP port", "7331")
  .option("-H, --host <host>", "HTTP host", "127.0.0.1")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .option("-w, --watch", "re-scan when files change")
  .option("--max-body-chars <n>", "body truncation limit for skills_get")
  .option("-l, --log-level <level>", "silent|error|warn|info|debug", "info")
  .action(async (options) => {
    const overrides: Record<string, unknown> = {
      logLevel: options.logLevel as LogLevel,
      watch: Boolean(options.watch),
    };
    if (options.root) overrides["roots"] = resolveRoots(options.root);
    if (options.maxBodyChars) overrides["maxBodyChars"] = Number(options.maxBodyChars);
    if (options.http) {
      overrides["http"] = {
        port: Number(options.port),
        host: options.host,
        path: "/mcp",
      };
    }

    const config = loadConfig(overrides);
    setLogLevel(config.logLevel);

    if (options.http) {
      const handle = await startHttp(config);
      process.stderr.write(`skillforge listening on ${handle.url}\n`);
      const shutdown = async () => {
        await handle.close();
        process.exit(0);
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
      return;
    }

    const forge = await createSkillForge(config);
    await startStdio(forge);
  });

program
  .command("list")
  .description("List indexed skills")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .option("--json", "machine readable output")
  .action(async (options) => {
    setLogLevel("silent");
    const config = loadConfig({ ...(options.root ? { roots: options.root } : {}) });
    const registry = new SkillRegistry({ roots: config.roots, maxDepth: config.maxDepth });
    await registry.scan();
    const skills = registry.list();

    if (options.json) {
      process.stdout.write(`${JSON.stringify(registry.toJSON(), null, 2)}\n`);
      return;
    }
    if (!skills.length) {
      process.stdout.write(`No skills found. Roots:\n${config.roots.map((r) => `  - ${r}`).join("\n")}\n`);
      return;
    }
    process.stdout.write(
      `${renderTable(
        ["NAME", "VERSION", "TOKENS", "FILES", "DESCRIPTION"],
        skills.map((skill) => [
          skill.name,
          skill.version,
          String(skill.tokens),
          String(skill.files),
          oneLine(skill.description, 70),
        ]),
      )}\n\n${skills.length} skill(s) across ${config.roots.length} root(s).\n`,
    );
  });

program
  .command("search <query>")
  .description("Search skills by name, description, tags and body")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .option("-n, --limit <n>", "max hits", "5")
  .action(async (query: string, options) => {
    setLogLevel("silent");
    const config = loadConfig({ ...(options.root ? { roots: options.root } : {}) });
    const registry = new SkillRegistry({ roots: config.roots, maxDepth: config.maxDepth });
    await registry.scan();
    const hits = registry.search(query, Number(options.limit));
    if (!hits.length) {
      process.stdout.write(`No match for "${query}".\n`);
      return;
    }
    for (const hit of hits) {
      process.stdout.write(
        `${hit.skill.name}  (score ${hit.score}, matched on ${hit.matchedOn})\n  ${oneLine(hit.skill.description, 110)}\n`,
      );
      if (hit.snippet) process.stdout.write(`  > ${hit.snippet}\n`);
      process.stdout.write("\n");
    }
  });

program
  .command("show <name>")
  .description("Print a skill's SKILL.md")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .action(async (name: string, options) => {
    setLogLevel("silent");
    const config = loadConfig({ ...(options.root ? { roots: options.root } : {}) });
    const registry = new SkillRegistry({ roots: config.roots, maxDepth: config.maxDepth });
    await registry.scan();
    const skill = registry.require(name);
    process.stdout.write(`# ${skill.name} (v${skill.version})\n${skill.dir}\n\n`);
    process.stdout.write(`${skill.body}\n`);
  });

program
  .command("validate [target]")
  .description("Validate one skill directory, or every indexed skill")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .option("--strict", "exit non-zero on warnings too")
  .action(async (target: string | undefined, options) => {
    setLogLevel("silent");
    const config = loadConfig({ ...(options.root ? { roots: options.root } : {}) });
    let dirs: string[];
    if (target) {
      const absolute = path.resolve(target);
      const stat = await fs.stat(absolute).catch(() => null);
      dirs = stat?.isDirectory() ? [absolute] : [];
      if (!dirs.length) {
        process.stdout.write(`Not a directory: ${absolute}\n`);
        process.exit(2);
      }
    } else {
      const registry = new SkillRegistry({ roots: config.roots, maxDepth: config.maxDepth });
      await registry.scan();
      dirs = registry.list().map((skill) => skill.path);
    }

    const report = await validateSkillDirs(dirs);
    process.stdout.write(`${formatReport(report)}\n`);
    const failed = report.errors > 0 || (options.strict && report.warnings > 0);
    process.exit(failed ? 1 : 0);
  });

program
  .command("init <name>")
  .description("Scaffold a new skill directory")
  .option("-d, --dir <dir>", "parent directory", "skills")
  .option("--description <text>", "skill description")
  .option("--tags <tags>", "comma separated tags", "general")
  .action(async (name: string, options) => {
    const parent = path.resolve(options.dir);
    const dir = path.join(parent, name);
    const entry = path.join(dir, "SKILL.md");
    await fs.mkdir(path.join(dir, "references"), { recursive: true });
    await fs.mkdir(path.join(dir, "scripts"), { recursive: true });

    const existing = await fs.readFile(entry, "utf8").catch(() => null);
    if (existing !== null) {
      process.stdout.write(`Refusing to overwrite ${entry}\n`);
      process.exit(1);
    }

    const frontmatter = buildFrontmatter({
      name,
      description:
        options.description ??
        `Describe what ${name} does and when to use it. Keep this under 1024 characters.`,
      version: "0.1.0",
      tags: String(options.tags).split(",").map((tag: string) => tag.trim()).filter(Boolean),
    });

    const body = [
      `# ${name.replace(/-/g, " ")}`,
      "",
      "## When to use",
      "",
      "- Trigger condition one.",
      "- Trigger condition two.",
      "",
      "## Workflow",
      "",
      "1. Gather the inputs listed below.",
      "2. Follow the steps in order; do not invent extra steps.",
      "3. Verify the result against the checklist.",
      "",
      "## Checklist",
      "",
      "- [ ] Output matches the requested format.",
      "- [ ] Every claim is traceable to an input.",
      "",
      "## References",
      "",
      "- `references/example.md` — replace with real material, or delete this line.",
      "",
    ].join("\n");

    await fs.writeFile(entry, `${frontmatter}${body}`, "utf8");
    await fs.writeFile(
      path.join(dir, "references", "example.md"),
      "# Reference placeholder\n\nDeep material that should not live in SKILL.md goes here.\n",
      "utf8",
    );
    process.stdout.write(`Created ${entry}\nNext: skillforge validate ${dir}\n`);
  });

program
  .command("index")
  .description("Write the registry index as JSON")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .option("-o, --out <file>", "output file", "index.json")
  .action(async (options) => {
    setLogLevel("silent");
    const config = loadConfig({ ...(options.root ? { roots: options.root } : {}) });
    const registry = new SkillRegistry({ roots: config.roots, maxDepth: config.maxDepth });
    await registry.scan();
    await fs.writeFile(path.resolve(options.out), `${JSON.stringify(registry.toJSON(), null, 2)}\n`, "utf8");
    process.stdout.write(`Wrote ${path.resolve(options.out)} (${registry.list().length} skills)\n`);
  });

program
  .command("config")
  .description("Print the effective configuration")
  .option("-r, --root <dir...>", "skill root directories (repeatable)")
  .action((options) => {
    setLogLevel("silent");
    process.stdout.write(`${describeConfig(loadConfig({ ...(options.root ? { roots: options.root } : {}) }))}\n`);
  });

program
  .command("info")
  .description("Print server identity and environment")
  .action(() => {
    process.stdout.write(
      [
        `${SERVER_NAME} v${SERVER_VERSION}`,
        `node    ${process.version}`,
        `platform ${process.platform} ${process.arch}`,
        `cwd     ${process.cwd()}`,
        "",
      ].join("\n"),
    );
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  process.stderr.write(`skillforge: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
