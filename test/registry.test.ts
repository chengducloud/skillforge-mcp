import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { SkillRegistry } from "../src/core/registry.js";
import { parseSkillFile } from "../src/core/frontmatter.js";

const SKILL_A = `---
name: alpha-report
description: Generate a weekly report from raw notes. Use when the user asks for a weekly summary.
version: 1.2.0
tags:
  - reporting
  - weekly
---

# Alpha report

Steps for the weekly report.
`;

const SKILL_B = `---
name: beta-review
description: Review a pull request for correctness and style. Use when the user pastes a diff.
version: 0.1.0
tags: [review, quality]
---

# Beta review

Look for correctness bugs first, then style nits.
`;

async function makeRegistry(): Promise<{ registry: SkillRegistry; root: string; cleanup: () => Promise<void> }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "skillforge-test-"));
  await fs.mkdir(path.join(root, "alpha-report", "references"), { recursive: true });
  await fs.mkdir(path.join(root, "beta-review"), { recursive: true });
  await fs.writeFile(path.join(root, "alpha-report", "SKILL.md"), SKILL_A, "utf8");
  await fs.writeFile(
    path.join(root, "alpha-report", "references", "format.md"),
    "# Format\n\nMarkdown table with columns: area, change, owner.\n",
    "utf8",
  );
  await fs.writeFile(path.join(root, "beta-review", "SKILL.md"), SKILL_B, "utf8");
  // Should be ignored: no SKILL.md
  await fs.mkdir(path.join(root, "not-a-skill"), { recursive: true });
  await fs.writeFile(path.join(root, "not-a-skill", "README.md"), "# nope\n", "utf8");

  const registry = new SkillRegistry({ roots: [root] });
  await registry.scan();
  return {
    registry,
    root,
    cleanup: async () => {
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}

test("parses frontmatter and derives defaults", () => {
  const parsed = parseSkillFile(SKILL_B, "beta-review");
  assert.equal(parsed.metadata.name, "beta-review");
  assert.equal(parsed.metadata.version, "0.1.0");
  assert.deepEqual(parsed.metadata.tags, ["review", "quality"]);
  assert.match(parsed.body, /Look for correctness/);
  assert.doesNotMatch(parsed.body, /^---/);
});

test("falls back to the directory name and first paragraph", () => {
  const parsed = parseSkillFile("# Just markdown\n\nNo frontmatter here at all.", "my-skill");
  assert.equal(parsed.metadata.name, "my-skill");
  assert.match(parsed.metadata.description, /No frontmatter/);
});

test("scan indexes only directories containing SKILL.md", async () => {
  const { registry, cleanup } = await makeRegistry();
  const skills = registry.list();
  assert.equal(skills.length, 2);
  assert.deepEqual(skills.map((skill) => skill.name), ["alpha-report", "beta-review"]);
  assert.equal(registry.get("alpha-report")?.files.length, 1);
  await cleanup();
});

test("rescan is incremental and detects changes", async () => {
  const { registry, root, cleanup } = await makeRegistry();
  const second = await registry.scan();
  assert.equal(second.added, 0);
  assert.equal(second.unchanged, 2);

  const entry = path.join(root, "beta-review", "SKILL.md");
  await fs.writeFile(entry, `${SKILL_B}\nNew paragraph appended after a save.\n`, "utf8");
  // mtime granularity differs per filesystem; bump it explicitly.
  const future = new Date(Date.now() + 5_000);
  await fs.utimes(entry, future, future);

  const third = await registry.scan();
  assert.equal(third.updated, 1);
  assert.match(registry.get("beta-review")!.body, /New paragraph/);
  await cleanup();
});

test("removed skills disappear on rescan", async () => {
  const { registry, root, cleanup } = await makeRegistry();
  await fs.rm(path.join(root, "beta-review"), { recursive: true, force: true });
  const result = await registry.scan();
  assert.equal(result.total, 1);
  assert.equal(result.removed, 1);
  assert.equal(registry.get("beta-review"), undefined);
  await cleanup();
});

test("search ranks name matches above body matches", async () => {
  const { registry, cleanup } = await makeRegistry();
  const hits = registry.search("weekly report");
  assert.ok(hits.length >= 1);
  assert.equal(hits[0]!.skill.name, "alpha-report");
  assert.ok(hits[0]!.score > 0);

  const review = registry.search("diff review");
  assert.equal(review[0]!.skill.name, "beta-review");
  await cleanup();
});

test("search returns nothing for unrelated queries", async () => {
  const { registry, cleanup } = await makeRegistry();
  assert.deepEqual(registry.search("kubernetes operator reconciliation"), []);
  await cleanup();
});

test("readResource reads bundled files and blocks traversal", async () => {
  const { registry, cleanup } = await makeRegistry();
  const file = await registry.readResource("alpha-report", "references/format.md");
  assert.match(file.content, /columns: area, change, owner/);
  assert.equal(file.mimeType, "text/markdown");

  const entry = await registry.readResource("alpha-report", "SKILL.md");
  assert.match(entry.content, /^---/);

  await assert.rejects(
    () => registry.readResource("alpha-report", "../../etc/passwd"),
    /traversal blocked/i,
  );
  await assert.rejects(() => registry.readResource("alpha-report", "references/missing.md"), /not found/i);
  await cleanup();
});

test("require() lists available skills in the error", async () => {
  const { registry, cleanup } = await makeRegistry();
  assert.throws(() => registry.require("nope"), /alpha-report, beta-review/);
  await cleanup();
});

test("stats and toJSON expose the index", async () => {
  const { registry, cleanup } = await makeRegistry();
  const stats = registry.stats();
  assert.equal(stats.skillCount, 2);
  assert.equal(stats.fileCount, 1);
  assert.ok(stats.totalBytes > 0);

  const json = registry.toJSON();
  assert.equal(json.skills.length, 2);
  assert.ok(json.skills.every((skill) => typeof skill.dir === "string"));
  await cleanup();
});
