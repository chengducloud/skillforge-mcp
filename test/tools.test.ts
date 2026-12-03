import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { SkillRegistry } from "../src/core/registry.js";
import { handleToolCall, type ToolContext } from "../src/tools/handlers.js";
import { TOOL_DEFINITIONS, TOOL_NAMES } from "../src/tools/definitions.js";
import { DEFAULT_CONFIG } from "../src/core/types.js";

async function setup(): Promise<{ ctx: ToolContext; cleanup: () => Promise<void> }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "skillforge-tools-"));
  await fs.mkdir(path.join(root, "changelog", "references"), { recursive: true });
  await fs.writeFile(
    path.join(root, "changelog", "SKILL.md"),
    `---
name: changelog
description: Build a changelog from merged pull requests. Use when the user asks what shipped.
version: 2.0.0
tags: [release, git]
allowed-tools: Read Grep
---

# Changelog

1. Collect merged PRs.
2. Group by area.
`,
    "utf8",
  );
  await fs.writeFile(path.join(root, "changelog", "references", "labels.md"), "# Labels\n\nfeat, fix, chore\n", "utf8");

  const registry = new SkillRegistry({ roots: [root] });
  await registry.scan();
  return {
    ctx: { registry, config: { ...DEFAULT_CONFIG, roots: [root] } },
    cleanup: async () => {
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}

function parse(result: { content: Array<{ type: string; text?: string }> }): any {
  return JSON.parse(result.content[0]?.text ?? "{}");
}

test("tool definitions are unique and documented", () => {
  assert.equal(new Set(TOOL_NAMES).size, TOOL_DEFINITIONS.length);
  for (const tool of TOOL_DEFINITIONS) {
    assert.ok(tool.description.length > 60, `${tool.name} needs a usage-oriented description`);
    assert.equal(tool.inputSchema.type, "object");
  }
});

test("skills_list omits bodies and reports counts", async () => {
  const { ctx, cleanup } = await setup();
  const payload = parse(await handleToolCall("skills_list", {}, ctx));
  assert.equal(payload.total, 1);
  assert.equal(payload.skills[0].name, "changelog");
  assert.equal(payload.skills[0].body, undefined);
  assert.deepEqual(payload.skills[0].allowedTools, ["Read", "Grep"]);
  await cleanup();
});

test("skills_list filters by tag", async () => {
  const { ctx, cleanup } = await setup();
  const hit = parse(await handleToolCall("skills_list", { tag: "git" }, ctx));
  assert.equal(hit.returned, 1);
  const miss = parse(await handleToolCall("skills_list", { tag: "kubernetes" }, ctx));
  assert.equal(miss.returned, 0);
  await cleanup();
});

test("skills_search returns a snippet and a next step", async () => {
  const { ctx, cleanup } = await setup();
  const payload = parse(await handleToolCall("skills_search", { query: "merged pull requests" }, ctx));
  assert.equal(payload.count, 1);
  assert.equal(payload.hits[0].name, "changelog");
  assert.match(payload.hint, /skills_get/);
  await cleanup();
});

test("skills_search without a query is an error result", async () => {
  const { ctx, cleanup } = await setup();
  const result = await handleToolCall("skills_search", {}, ctx);
  assert.equal(result.isError, true);
  await cleanup();
});

test("skills_get truncates long bodies and lists the manifest", async () => {
  const { ctx, cleanup } = await setup();
  const payload = parse(await handleToolCall("skills_get", { name: "changelog", maxChars: 40 }, ctx));
  assert.equal(payload.truncated, true);
  assert.match(payload.body, /truncated/);
  assert.equal(payload.manifest.length, 1);
  assert.equal(payload.manifest[0].path, "references/labels.md");
  await cleanup();
});

test("skills_read_resource guards traversal", async () => {
  const { ctx, cleanup } = await setup();
  const ok = parse(
    await handleToolCall("skills_read_resource", { name: "changelog", path: "references/labels.md" }, ctx),
  );
  assert.match(ok.content, /feat, fix, chore/);

  const blocked = await handleToolCall(
    "skills_read_resource",
    { name: "changelog", path: "../../../etc/passwd" },
    ctx,
  );
  assert.equal(blocked.isError, true);
  await cleanup();
});

test("skills_validate reports per-skill results", async () => {
  const { ctx, cleanup } = await setup();
  const report = parse(await handleToolCall("skills_validate", { name: "changelog" }, ctx));
  assert.equal(typeof report.ok, "boolean");
  assert.ok(report.issues.length >= 0);
  await cleanup();
});

test("skills_stats and skills_reload work", async () => {
  const { ctx, cleanup } = await setup();
  const stats = parse(await handleToolCall("skills_stats", {}, ctx));
  assert.equal(stats.skillCount, 1);

  const reload = parse(await handleToolCall("skills_reload", {}, ctx));
  assert.deepEqual(reload.skills, ["changelog"]);
  await cleanup();
});

test("unknown tools fail with the available list", async () => {
  const { ctx, cleanup } = await setup();
  const result = await handleToolCall("skills_delete_everything", {}, ctx);
  assert.equal(result.isError, true);
  assert.match(result.content[0]!.text!, /Unknown tool/);
  await cleanup();
});
