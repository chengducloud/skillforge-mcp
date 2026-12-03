# Release notes template

```markdown
## <version> — <YYYY-MM-DD>

### Breaking changes

- **<what changed>** — <who is affected>. Before: `<old>` · After: `<new>` (#123)

### Added

- <user-visible capability> (#123)

### Changed

- <behaviour that changed> (#124)

### Fixed

- <bug that no longer happens, with the symptom the user saw> (#125)

### Security

- <issue and the version that fixes it>. Thanks to <reporter>. (#126)

### Upgrade steps

1. `npm install package@<version>`
2. Rename config key `oldKey` to `newKey`
```

## Filled example

```markdown
## 2.3.0 — 2026-04-12

### Breaking changes

- **`client.query()` is now async** — everyone calling it synchronously. Before: `const rows = client.query(sql)` · After: `const rows = await client.query(sql)` (#812)

### Added

- Streaming CSV export for reports over 100k rows (#798)
- `--dry-run` flag on `migrate` (#805)

### Changed

- Connection pool now reclaims idle sockets after 30s, cutting held connections by ~60% (#810)

### Fixed

- Retried requests no longer duplicate rows when the first attempt timed out after the server committed (#817)

### Upgrade steps

1. `npm install @acme/db@2.3.0`
2. Add `await` to every `client.query()` call site (`grep -rn "client.query(" src`)
```

## Style rules

| Instead of | Write |
| --- | --- |
| Refactored the auth middleware | Session cookies now expire after 30 days |
| Fixed NPE in formatter | Formatting no longer crashes on files with a BOM |
| Performance improvements | Report export is 4× faster (12s → 3s on 50k rows) |
| Misc fixes | (list them, or drop them) |
