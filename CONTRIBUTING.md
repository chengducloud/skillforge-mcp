# Contributing

## 开发

```bash
npm install
npm run dev          # tsx watch
npm test             # 28 个用例
npm run typecheck
npm run build
```

## 提交前

1. `npm test` 全绿
2. `npm run typecheck` 无错误
3. `node dist/cli.js validate --strict` 通过（如果你改了 `skills/` 下的内容）
4. 新增工具时同步更新 README 的「MCP 工具参考」表格

## 代码约定

- **`core/` 不得 import `@modelcontextprotocol/sdk`。** 领域逻辑必须能被测试直接调用，不需要起服务。
- **日志一律走 `log.*`（stderr）。** 禁止 `console.log`：stdio 传输下它会污染 JSON-RPC 流。
- **工具返回 JSON 文本，不用 `structuredContent`。** 除非同时提供 `outputSchema`，否则严格客户端会拒收。
- **新增工具必须只读**，或在描述里明确写清楚副作用。默认假设用户会把真实技能库指过来。
- **错误不要抛到协议层。** 工具内部异常一律转成 `{ isError: true, content: [...] }`。

## 新增一个工具

1. 在 `src/tools/definitions.ts` 加 schema；`description` 必须写清「什么时候调用」，而不只是「做什么」。
2. 在 `src/tools/handlers.ts` 的 switch 里加 case，参数用 `asString` / `asNumber` / `asBoolean` 取。
3. 在 `test/tools.test.ts` 加用例，至少覆盖正常路径 + 参数缺失。
4. 更新 README 的工具表格与 CHANGELOG。

## 新增一个技能

```bash
node dist/cli.js init my-skill --description "..." --tags a,b
node dist/cli.js validate skills/my-skill --strict
```

写作规范见 [docs/SKILL-FORMAT.md](docs/SKILL-FORMAT.md)。

## 提交信息

Conventional Commits：`feat:` / `fix:` / `docs:` / `refactor:` / `test:` / `chore:`。
改动对外行为时，在正文里说明「为什么」而不是「改了什么」——diff 已经说明后者了。
