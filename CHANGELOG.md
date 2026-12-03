# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows [SemVer](https://semver.org/).

## [0.1.0] — 2026-12-03

首个可用版本：把本地 Agent Skills 目录变成 MCP 服务。

### Added

- **Registry**：多根目录扫描（`--root` 可重复）、`~` 展开、最多 3 层嵌套、`SKILL.md` 的 `mtime` 增量缓存、同名技能后者覆盖。
- **7 个 MCP 工具**：`skills_list`、`skills_search`、`skills_get`、`skills_read_resource`、`skills_validate`、`skills_stats`、`skills_reload`。全部只读。
- **3 类 MCP 资源**：`skill://index`、`skill://{name}/SKILL.md`、`skill://{name}/files/{path}`，附带 Resource Templates 供客户端补全。
- **2 个 MCP 提示词**：`use-skill`（注入技能正文并执行）、`author-skill`（引导按规范新写技能）。
- **渐进式披露**：目录不带正文；`skills_get` 超限截断并返回 `truncated` + 下一步提示；`skills_read_resource` 按需读单文件。
- **校验器**：17 条规则（error / warning / info），`--strict` 模式下 warning 也失败，可用于 CI。
- **CLI**：`serve` / `list` / `search` / `show` / `validate` / `init` / `index` / `config` / `info`。
- **双传输**：stdio（桌面客户端默认）与 stateless Streamable HTTP（容器/远程）。
- **可选文件监听**：chokidar + 300ms 去抖，编辑器保存后自动重建索引。
- **示例技能**：`code-review`、`release-notes`、`api-design`，各带 `references/`，其中 `release-notes` 附带 `scripts/collect.sh`。
- **测试**：28 个用例（`node:test` + `tsx`），覆盖扫描、缓存失效、搜索排序、路径穿越防护、每条校验规则、工具契约。
- **工程化**：TypeScript strict、Dockerfile、GitHub Actions（Linux + Windows × Node 20/22）、端到端 MCP 客户端示例。

### Security

- `skills_read_resource` 拒绝任何逃逸技能目录的路径（`../`、绝对路径）。
- 服务不执行技能内的任何脚本，只做读取与返回。

[0.1.0]: https://github.com/chengducloud/skillforge-mcp/releases/tag/v0.1.0
