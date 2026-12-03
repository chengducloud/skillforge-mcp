# Architecture

## 1. 目标与约束

SkillForge MCP 是一个**只读的本地技能注册中心**，通过 MCP 暴露给任意客户端。三条硬约束决定了全部设计：

1. **目录必须便宜。** 任何"顺手返回正文"的实现都会让上下文预算失控。目录 = 名字 + 描述 + token 成本，仅此而已。
2. **协议帧与日志必须隔离。** stdio 传输下 stdout 是 JSON-RPC 通道。一个 `console.log` 就能让整个会话失效，且症状极难排查（客户端只报 "connection closed"）。
3. **绝不写用户文件。** 服务的价值在于可信；任何"顺手帮你整理一下"的能力都会让用户不敢把真实技能库指过来。

## 2. 分层

```text
transports  ── 只负责把字节变成 request/notification，以及反向
    │
protocol surface (tools / resources / prompts) ── 只负责 schema 与参数校验
    │
core (registry / frontmatter / validator / watcher) ── 纯领域逻辑，零 MCP 依赖
    │
filesystem
```

`core` 不 import 任何 `@modelcontextprotocol/sdk`，这是刻意的：它让 28 个测试可以在 2.7 秒内跑完而不需要起服务，也让 registry 可以被 CLI、HTTP handler、未来的 Web UI 复用。

## 3. 扫描与缓存

### 目录发现

```text
for root in roots:
    if root/SKILL.md exists        → 该 root 本身就是一个技能
    else
        for child in root/*:
            if child/SKILL.md      → 技能
            else if depth < maxDepth → 递归
```

不进入 `node_modules` / `.git` / `dist` / 任意以 `.` 开头的目录。`maxDepth` 默认 3，覆盖 `skills/category/name/` 这种分类布局。

### 增量

缓存键是**技能目录的绝对路径**，失效依据是 `SKILL.md` 的 `mtimeMs`：

| 场景 | 行为 |
| --- | --- |
| mtime 未变 | 复用缓存对象，计入 `unchanged` |
| mtime 变化 | 重新解析并重建文件清单，计入 `updated` |
| 目录消失 | 从 map 中移除，计入 `removed` |
| 新目录 | 加载并计入 `added` |

`mtimeMs` 而非内容哈希：内容哈希需要读全文件，而读文件正是我们要省掉的成本。代价是"同一毫秒内改两次且大小不变"会漏检——在编辑器场景下可以忽略（`watcher` 会兜底）。

### 同名冲突

`roots` 按顺序扫描，后出现的技能覆盖先出现的。这让「内置技能 + `~/.agent-skills` 个人覆盖」成为默认能力，而不需要用户改文件名。

## 4. 搜索打分

词法加权，全部可解释：

| 信号 | 分值 |
| --- | --- |
| name 完全等于 query | +120 |
| name 包含 query（空格转连字符） | +80 |
| 每个 token 命中 name | +40 |
| 每个 token 精确命中 tag | +30 |
| 每个 token 部分命中 tag | +15 |
| 每个 token 命中 description | +18 |
| 每个 token 在 body 中出现 | +3 / 次（单 token 上限 5 次） |

`matchedOn` 记录最强信号来自哪个字段，随结果一起返回。body 命中次数做了上限，防止一个啰嗦的技能靠篇幅刷分。

停用词表很小（英文常见虚词 + 几个中文虚词），因为它只影响 token 拆分质量，不影响正确性。

## 5. 资源 URI

```text
skill://index                     完整目录 JSON
skill://{name}/SKILL.md           单技能正文
skill://{name}/files/{path}       技能内文件
```

解析时 `new URL()` → `protocol === "skill:"` → `hostname` 即技能名，`pathname` 去掉 `/files/` 前缀即相对路径。

**路径防护**：`path.resolve(skill.dir, target)` 之后必须仍以 `skill.dir + path.sep` 为前缀（或恰好相等）。`../../etc/passwd`、绝对路径、symlink 逃逸都被这一条拦住。这一检查在 `registry.readResource` 里，不在工具层——任何调用方都受保护。

**二进制处理**：按扩展名白名单（png/jpg/pdf/zip/...）直接返回元信息描述，不尝试 UTF-8 解码。否则 `readFile(..., 'utf8')` 会把图片变成替换字符，模型会以为文件损坏。

## 6. 传输

### stdio

```ts
const transport = new StdioServerTransport();
await server.connect(transport);
```

生命周期与父进程绑定：客户端关闭 stdin，进程退出。`SIGINT`/`SIGTERM` 上做优雅关闭。

### Streamable HTTP（stateless）

```ts
app.post("/mcp", async (req, res) => {
  const server = buildServer(sharedRegistry, config);   // 每请求一个新 protocol 对象
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,                      // stateless
    enableJsonResponse: true,
  });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
```

为什么 stateless：

- 只读目录服务没有跨请求状态，session 只会带来内存泄漏和"断了要重连"的问题。
- 水平扩展不需要 sticky session。
- `registry` 是共享的且已预热，所以每请求的额外成本只是构造一个 handler 表。

代价：不支持 server→client 的 SSE 推送（`tools/list_changed` 之类）。本项目静态配置，不需要。

`GET /mcp` 与 `DELETE /mcp` 明确返回 405，而不是挂起——挂起会让客户端误以为在等流。

## 7. 校验器

规则分三级，对应三种动作：

- **error** → 技能大概率不可用（名字不合规、正文为空、描述缺失）。CI 应失败。
- **warning** → 能用但会打折（描述太短、正文过大、链接断）。`--strict` 下失败。
- **info** → 风格建议（无一级标题、残留 TODO）。

设计原则：**只检查"影响 agent 使用"的东西**，不检查排版偏好。markdown 列表用 `-` 还是 `*`、标题层级是否跳号，一律不管——那属于 linter 的领域，不是技能注册中心的。

## 8. 错误处理

| 层 | 策略 |
| --- | --- |
| frontmatter 解析 | YAML 损坏 → 整篇当正文，技能仍可用；字段类型错 → 降级为字符串或丢弃 |
| 工具参数 | 缺必填参数返回 `isError: true` + 可读说明，不抛异常给协议层 |
| 文件读取 | 不存在 / 越界 / 二进制都有明确返回，不静默 |
| 服务启动 | 根目录不存在只 warn，不退出——用户可能在多机同步，某个根暂时缺失是常态 |

## 9. 已知取舍

- **token 估算是 `chars/4`、CJK `chars/1.6`**，误差 ~10%。换取零依赖和毫秒级速度。目录用途是排序与预算提示，不需要精确。
- **无向量检索**。词法 + 可解释打分在 5-50 个技能规模下足够，且不引入外部服务。规模上百时计划做混合检索。
- **每次 `skills_get` 都重读正文**（不走缓存），因为用户可能在会话中途编辑了技能。正文通常 <20KB，一次读盘远比"读到旧版本"代价低。
