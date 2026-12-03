# SKILL.md 写作规范

这份文档回答一个问题：**什么样的 SKILL.md 能让 agent 用得对？**

## 1. 描述（description）是唯一重要的字段

模型在选技能时，只看得到 `name` 和 `description`。正文写得再好，描述没让人（和模型）看懂，这个技能就等于不存在。

**坏：**

```yaml
description: A tool for release notes.
```

**好：**

```yaml
description: Turn merged pull requests into user-facing release notes, grouped by area with a breaking-changes section. Use when the user asks for a changelog, release notes, or "what shipped".
```

三条规则：

1. **说什么**（Turn merged PRs into release notes）
2. **什么时候用**（Use when the user asks for a changelog）
3. **不要写实现**（别提"调用 scripts/foo.py"，那是正文的事）

长度控制在 200-500 字符。太短没信息，太长会挤掉其他技能的预算。

## 2. 正文是路由器，不是百科

一句可以贴在墙上的话：**SKILL.md 的正文越长，它被完整加载的概率越低。**

正文目标 400-1500 token，结构固定：

```markdown
# 技能名

一句话说明这个技能的核心原则。

## When to use
- 触发条件（具体到用户会怎么说）

## Workflow
1. 第一步（可验证的动作）
2. 第二步
3. 第三步

## Rules
- 硬性约束、反模式、边界条件

## Output contract
期望的输出结构（如果格式重要）

## References
- `references/xxx.md` — 什么时候该读它
```

## 3. 什么时候拆到 references/

| 内容 | 放哪 | 理由 |
| --- | --- | --- |
| 步骤流程 | SKILL.md | 每次执行都要看 |
| 10 行以内的例子 | SKILL.md | 上下文价值高 |
| 长表格（>20 行） | references/ | 只有部分任务需要 |
| 完整规范原文 | references/ | 长度不可控 |
| 语言/框架专属清单 | references/ | 按需加载 |
| 可执行脚本 | scripts/ | 让模型调用而非抄写 |
| 模板骨架 | assets/ 或 references/ | 复用而非重写 |

**关键**：每个 references 文件都要在正文里被**指名**，并说明"什么时候读它"。没有指名的参考文件，模型永远不会读——等于写完就埋了。

## 4. allowed-tools

只列这个技能**真的需要**的工具。声明越窄，模型越不会跑偏，用户也越放心。

```yaml
allowed-tools: Read Grep        # 审查类技能
allowed-tools: Read Write Bash  # 生成类技能
```

## 5. 版本与标签

- `version` 用 semver。改流程 = minor，改输出契约 = major。
- `tags` 是搜索的强信号，2-5 个足够。别把同义词全塞进去。

## 6. 常见错误

| 错误 | 后果 | 修法 |
| --- | --- | --- |
| 描述只写"做什么" | 模型不知道何时触发 | 补 "Use when..." |
| 正文塞满背景知识 | 每次加载都烧预算 | 移到 references/ |
| 相对链接指向不存在的文件 | 模型读取失败、链路中断 | `skillforge validate` |
| 名字用下划线或大写 | 部分客户端查找失败 | kebab-case |
| 名字和目录名不一致 | 按路径解析的客户端找不到 | 保持一致 |
| 步骤含糊（"处理数据"） | 输出不稳定 | 每步写成可验证的动作 |
| 没有输出契约 | 每次格式都不一样 | 加 `## Output contract` |

## 7. 自检清单

```bash
skillforge validate skills/my-skill --strict
```

提交前人工确认：

- [ ] 一个从没接触过这个领域的人，读完描述能判断"什么时候该用它"
- [ ] 正文里没有"如上所述""参见上文"（加载是截断的，指代会失效）
- [ ] 每个 references 文件都在正文中被指名
- [ ] 输出格式明确到可以直接贴进 PR
- [ ] 没有任何 TODO
