---
name: release-notes
description: Turn merged pull requests or commit history into user-facing release notes, grouped by area with a breaking-changes section. Use when the user asks for a changelog, release notes, or "what shipped".
version: 1.1.0
license: MIT
tags:
  - release
  - changelog
  - git
allowed-tools: Read Grep Bash
metadata:
  language: en
  output: markdown
---

# Release notes

Write for the person upgrading, not for the person who wrote the code. If a
sentence only makes sense to the author, rewrite it.

## Workflow

1. **Collect the raw material.**
   - With a git repo: `scripts/collect.sh <from-tag> <to-tag>` prints one line per
     merged commit, filtered to conventional prefixes.
   - Otherwise, ask for the PR list and work from titles + labels.
2. **Classify** each entry into exactly one bucket:
   `Added` · `Changed` · `Fixed` · `Deprecated` · `Removed` · `Security`.
3. **Rewrite titles.** A PR title describes the implementation; a release note
   describes the effect. "Refactor auth middleware" → "Session cookies now expire
   after 30 days".
4. **Flag breaking changes.** Anything that requires the user to edit code or
   config goes in a `## Breaking changes` section at the very top, with a
   before/after snippet.
5. **Link, don't dump.** Each entry ends with `(#123)` when a PR number is known.
6. **Render** using `references/template.md`.

## Rules

- Never invent an item. If the raw material is ambiguous, keep the original title
  and add `— needs clarification` rather than guessing.
- No internal jargon: "reduced p99 latency from 840ms to 120ms" beats
  "optimised hot path".
- Merge duplicate entries; three PRs fixing the same bug is one note.
- If there are no breaking changes, omit the section entirely — do not write
  "None".

## Output contract

1. Version heading (`## 1.4.0 — 2026-04-12`) unless the user gave one.
2. `## Breaking changes` (only when non-empty).
3. One section per bucket, in the order listed above, bullet per change.
4. `## Upgrade steps` when anything needs action.

## References

- `references/template.md` — copy-paste skeleton with a filled example.
- `scripts/collect.sh` — git log extractor used in step 1.
