---
name: code-review
description: Review a diff or pull request for correctness, security and maintainability, then produce a prioritised report. Use when the user pastes a diff, links a PR, or asks for a code review before merging.
version: 1.0.0
license: MIT
tags:
  - code-review
  - quality
  - security
allowed-tools: Read Grep Glob Bash
metadata:
  language: en
  maintainer: skillforge
---

# Code review

Review the change, not the author. Every comment must be actionable: say what is
wrong, why it matters, and what to do instead.

## Workflow

1. **Establish intent.** Read the PR description and the commit messages. If the
   goal is unclear, state the goal you *inferred* at the top of the report.
2. **Map the blast radius.** Use `Grep`/`Glob` to find callers of every changed
   public symbol. A diff that looks local but changes a shared helper is where
   regressions hide.
3. **Read the diff twice.**
   - Pass 1 — correctness: control flow, error paths, off-by-one, null/undefined,
     concurrency, resource cleanup, transaction boundaries.
   - Pass 2 — contract: public API shape, backwards compatibility, config defaults,
     migrations, logging that would wake someone at 3am.
4. **Score findings** with the severity ladder in `references/severity.md`.
   Never mix blocking and non-blocking items in one list.
5. **Write the report** in this order: verdict, blocking issues, non-blocking
   issues, questions, praise (one genuine thing worth keeping).

## Rules

- One issue per comment. Bundling three concerns into one paragraph gets two ignored.
- Quote the smallest relevant snippet, with `file:line`.
- If a concern is speculative, label it `question` — not `bug`.
- Do not restyle code the project has not agreed to lint for. Check
  `.editorconfig`, lint config and nearby code before flagging formatting.
- Never approve a change that adds a dependency without checking license and
  maintenance status.

## Output contract

```markdown
## Verdict
<approve | approve with nits | request changes>

## Blocking
1. `path/file.ts:42` — <what breaks> → <fix>

## Non-blocking
- `path/file.ts:88` — <improvement>

## Questions
- <anything you could not verify>

## What's good
- <one specific thing>
```

## References

- `references/severity.md` — the severity ladder and examples.
- `references/review-checklist.md` — per-language and cross-cutting checks.
