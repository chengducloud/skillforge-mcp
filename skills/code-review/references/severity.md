# Severity ladder

Use exactly four levels. Anything that does not fit is not a finding.

| Level | Meaning | Merge impact |
| --- | --- | --- |
| `blocker` | Data loss, security hole, crash, broken build, silent wrong result | Must fix before merge |
| `major` | Incorrect behaviour on a realistic input, resource leak, missing error handling on an external call | Should fix before merge |
| `minor` | Maintainability problem, duplicated logic, misleading name, missing test for a branch | Fix now or file a follow-up |
| `nit` | Style, wording, micro-optimisation with no measured impact | Author's call |

## Calibration examples

- `blocker` — `await` missing on a write inside a loop; the function returns before
  the data is durable.
- `blocker` — SQL built by string concatenation from a request parameter.
- `major` — retry loop without backoff against a rate-limited API.
- `major` — new branch with no test, where the branch is reachable in production.
- `minor` — 60-line function doing three things; suggest the split, do not demand it.
- `nit` — `data` → `payload`, or a comment that restates the code.

## Anti-patterns

- **Severity inflation.** Calling a naming issue a `blocker` teaches the author to
  ignore severities.
- **Praise sandwiches.** Structure beats politeness theatre: verdict first, then
  findings sorted by severity.
- **Drive-by refactors.** "While you're here, also rename X" belongs in a separate PR.
