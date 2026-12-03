import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatReport, validateSkillDir, validateSkillSource } from "../src/core/validator.js";

const GOOD = `---
name: release-notes
description: Turn a list of merged PRs into user-facing release notes. Use when the user asks for a changelog.
version: 1.0.0
tags: [release, changelog]
---

# Release notes

1. Group changes by area.
2. Write in past tense.
`;

test("a well formed skill passes with no errors", () => {
  const report = validateSkillSource(GOOD, { dirName: "release-notes" });
  assert.equal(report.ok, true, formatReport(report));
  assert.equal(report.errors, 0);
});

test("missing frontmatter is an error", () => {
  const report = validateSkillSource("# no frontmatter", { dirName: "release-notes" });
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((issue) => issue.code === "frontmatter/missing"));
});

test("non kebab-case names are rejected", () => {
  const source = GOOD.replace("name: release-notes", "name: Release_Notes");
  const report = validateSkillSource(source, { dirName: "release-notes" });
  assert.ok(report.issues.some((issue) => issue.code === "name/invalid-format"));
});

test("directory mismatch produces a warning, not an error", () => {
  const report = validateSkillSource(GOOD, { dirName: "changelog" });
  const issue = report.issues.find((item) => item.code === "name/dir-mismatch");
  assert.equal(issue?.level, "warning");
  assert.equal(report.ok, true);
});

test("short descriptions are flagged", () => {
  const source = GOOD.replace(/^description: .*$/m, "description: short");
  const report = validateSkillSource(source, { dirName: "release-notes" });
  assert.ok(report.issues.some((issue) => issue.code === "description/too-short"));
});

test("empty bodies are an error", () => {
  const source = `---\nname: release-notes\ndescription: Turns PRs into release notes. Use when the user asks for a changelog.\nversion: 1.0.0\n---\n\n`;
  const report = validateSkillSource(source, { dirName: "release-notes" });
  assert.ok(report.issues.some((issue) => issue.code === "body/empty"));
});

test("broken relative links are reported", () => {
  const source = `${GOOD}\nSee [the template](references/template.md).\n`;
  const report = validateSkillSource(source, {
    dirName: "release-notes",
    siblingFiles: ["SKILL.md"],
  });
  const issue = report.issues.find((item) => item.code === "link/broken");
  assert.equal(issue?.level, "warning");
});

test("validateSkillDir checks the directory on disk", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "skillforge-validate-"));
  const dir = path.join(root, "release-notes");
  await fs.mkdir(path.join(dir, "references"), { recursive: true });
  await fs.writeFile(path.join(dir, "SKILL.md"), GOOD, "utf8");
  await fs.writeFile(path.join(dir, "references", "template.md"), "# t\n", "utf8");

  const report = await validateSkillDir(dir);
  assert.equal(report.ok, true, formatReport(report));

  const missing = await validateSkillDir(path.join(root, "ghost"));
  assert.equal(missing.ok, false);
  assert.ok(missing.issues.some((issue) => issue.code === "file/missing"));

  await fs.rm(root, { recursive: true, force: true });
});
