> Read in: **[简体中文](./README.md)** · [English](./README.en.md)
# DeepSeek Extractor

把 `chat.deepseek.com` 的分享对话，**逐字**重建成一棵 Obsidian 笔记树：按主题一文件、原文照录、双链互通。

A portable agent instruction pack that turns a DeepSeek share link into an Obsidian vault — verbatim, topic-split, fully interlinked.

---

## 它解决什么问题

分享链接里的对话读起来很痛苦：几十轮问答平铺在一条长页面上，思考过程和正文混在一起，复制出来还带平台水印。手工整理要么漏内容，要么忍不住改写原文。

这个工具包把流程固定成四步，并且**带逐字校验**：

1. 从公开接口抓取完整对话（含 AI 思考过程）
2. 由 Agent 划主题、起标题、分目录
3. 生成 Obsidian 文件树（frontmatter + callout + 双链 + MOC 总览）
4. 逐片段断言原文必须逐字出现在对应文件里，不通过不交付

## 特性

- **不摘要、不改写**：正文等于原文，`verify_vault.js` 会逐个片段比对，任何改写或截断都会报 `MISS`
- **思考过程单独存档**：收在折叠 callout `> [!quote]-` 里，不混进正文也不丢弃
- **平台无关**：主体是纯 Markdown，无 YAML 头、无技能声明，可喂给任何 Agent
- **零依赖**：三个脚本只用 Node.js 标准库，不需要 `npm install`
- **免登录抓取**：走公开分享接口，不需要账号或 Cookie
- **断网有退路**：接口失效时改为浏览器取文本，仍按同一契约落盘

## 文件结构

```text
deepseek-sharelink-extractor/
├── README.md                              # 本文件（中英双语）
├── README.en.md                           # 纯英文版
├── LICENSE                                # Apache License 2.0
└── deepseek-extractor-portable/
    ├── DEEPSEEK-EXTRACTOR.md              # 可迁移指令包，中文产出（三个脚本全量内嵌）
    ├── DEEPSEEK-EXTRACTOR.en.md           # 可迁移指令包，英文产出（三个脚本全量内嵌）
    └── scripts/
        ├── cn/                            # 中文产出脚本
        │   ├── fetch_share.js             # 抓取分享对话 → share.json
        │   ├── build_vault.js             # 划主题 → 生成 Obsidian 文件树
        │   └── verify_vault.js            # 逐片段校验原文完整
        └── en/                            # 英文产出脚本
            ├── fetch_share.js
            ├── build_vault.js
            └── verify_vault.js
```

`DEEPSEEK-EXTRACTOR.md` 与 `scripts/cn/` 完全等价，`DEEPSEEK-EXTRACTOR.en.md` 与 `scripts/en/` 完全等价：能读写文件的 Agent 直接调脚本，只能对话的 Agent 把指令包整篇粘贴即可。

两套指令包只差产出语言：`scripts/cn/` 生成中文脚手架（`00 总览.md`、`## 提问（用户原话）`、`> [!question] 用户`），`scripts/en/` 生成英文脚手架（`00 Overview.md`、`## Question (verbatim)`、`> [!question] User`）。主题标题、目录名与 frontmatter 取值始终跟随 `topics.json`。

## 环境要求

- Node.js **18+**（脚本仅用 `https`、`fs`、`path`）
- 一个能执行命令、能写文件的 Agent（Claude Code、Cursor、Cline、Codex CLI、Gemini CLI、Trae 等）
- 目标为 Obsidian 库（用到 callout、双链、frontmatter；其他 Markdown 工具也能读，只是语法不生效）

## 使用方式

### 方式一：文件型 Agent（推荐）

把指令包放进仓库或工作目录，让 Agent 读到它：

```bash
# 以 AGENTS.md / CLAUDE.md / GEMINI.md 任一命名放到项目根目录
cp deepseek-extractor-portable/DEEPSEEK-EXTRACTOR.md ./AGENTS.md
```

然后直接把链接丢给 Agent：

> 帮我把这个分享对话整理成 Obsidian 笔记：https://chat.deepseek.com/share/xxxxxxxx

Agent 会依次跑完抓取 → 划主题 → 生成 → 校验，并在最后报告消息数、字数与文件树。

### 方式二：直接调脚本

```bash
# 1. 抓取（参数可以是完整链接，也可以只是 share_id）
node scripts/cn/fetch_share.js https://chat.deepseek.com/share/xxxxxxxx ./tmp/share.json

# 2. 生成主题草稿
node scripts/cn/build_vault.js ./tmp/share.json ./out
#    → 得到 ./out/topics.draft.json，按自己的理解改标题、目录、tags、desc

# 3. 按草稿生成文件树
node scripts/cn/build_vault.js ./tmp/share.json ./out ./out/topics.draft.json

# 4. 逐字校验（必须输出 ALL OK）
node scripts/cn/verify_vault.js ./tmp/share.json ./out ./out/topics.draft.json
```

抓取成功会打印：

```text
share_id: xxxxxxxx
消息数: 42（用户 21 / AI 21）
片段数: 63，总字数: 48213
已写入: .../tmp/share.json
元信息: .../tmp/share.meta.json
```

> 注意：`build_vault.js` 会**清空**目标目录后重建。指向已存在的笔记目录前，先确认里面没有你自己的文件。

### 方式三：纯对话 Agent

把 `DEEPSEEK-EXTRACTOR.md` 全文作为系统提示或首条消息粘贴，即可获得同样的执行流程；若它没有文件写入能力，会退化为「按契约输出各文件内容」。

## 输出契约

生成结果长这样：

```text
<系列名>/
├── 00 总览.md
├── 01 输入范式/
│   ├── 01 输入分层与手势的生态位.md
│   └── 02 ……
└── 02 融合与反馈/
    └── 03 ……
```

每个主题文件：

- **frontmatter**：`title`、`aliases`、`type: 对话主题`、`series`、`order`、`source`、`source_title`、`message_range`、`collected`、`tags`、`related`
- **提问**：`> [!question] 用户` callout，用户原话
- **回答**：AI 思考过程进折叠 callout `> [!quote]- AI 思考过程（点击展开）`，正文照录、整体降一级标题
- **导航**：`[[00 总览]]` + 上下篇双链
- **页脚**：消息区间、来源链接、`正文照录未改写` 声明

`00 总览.md` 作为 MOC，含主题地图表格、逐主题导览、文件树、关键词。

平台水印（`This response is AI-generated, for reference only.`）属界面提示，不逐条收录，在总览里统一说明一次。

## topics.json

划主题是**唯一需要人判断**的一步。脚本先给草稿，你改完再生成：

```json
{
  "series": "手势空间输入",
  "source_url": "https://chat.deepseek.com/share/<id>",
  "collected": "2026-12-25",
  "base_tags": ["手势空间输入", "AI对话整理"],
  "keywords": ["#手势空间输入", "#多模态交互"],
  "folders": [
    {
      "name": "01 输入范式",
      "topics": [
        {
          "no": "01",
          "file": "01 输入分层与手势的生态位",
          "title": "输入分层与手势的生态位",
          "tags": ["输入范式"],
          "desc": "一句话点题，必须能在该轮 AI 原文里找到对应表述",
          "msgs": [0, 1]
        }
      ]
    }
  ]
}
```

`msgs` 是闭区间消息序号，必须覆盖该主题全部消息。一段多轮追问可以合成一个主题。

划主题的几条硬规则：

- 一轮问答即一个主题；某轮回复本身已是成篇文档时，该轮独立成文件，用它的自带一级标题
- 标题用内容实质命名，不出现「第 N 轮」「对话整理」这类空壳词
- 一级目录 3–5 个，按概念层级推进；每个目录 2–4 篇
- `desc` 从原文里取，不凭空归纳
- 文件名 = 两位序号 + 空格 + 主题名，去掉 `/ \ : * ? " < > |`
- `tags` 与 `keywords` 取原文高频概念，不造词

## 校验机制

`verify_vault.js` 对每条消息的每个片段做归一化后比对：

- 去掉 callout / 引用前缀 `>`
- 去掉标题标记 `#`（兼容整体降级）
- 折叠空白、丢弃空行

归一化后原文必须**逐字**出现在对应主题文件中。输出：

```text
ALL OK 12/12 个主题文件，36 个片段逐字一致
```

出现 `FAILED` 或 `MISS` 即表示有片段被改写、截断或漏放，必须修好再交付。

## 抓取失败怎么办

接口可能因风控、改版或限流返回非 200 / 非 JSON。退路是浏览器打开分享页取文本：

| 内容 | 选择器 |
|---|---|
| 消息容器 | `.ds-message` |
| AI 正文 | `.ds-assistant-message-main-content` |
| 思考过程 | `.ds-think-content` |

组装成与 `share.json` 等价的 JSON 后照常跑步骤 2–4：

```json
{ "data": { "biz_data": { "title": "…", "messages": [
  { "role": "USER", "fragments": [ { "type": "REQUEST", "content": "…" } ] },
  { "role": "ASSISTANT", "fragments": [
      { "type": "THINK", "content": "…" },
      { "type": "RESPONSE", "content": "…" } ] }
] } } }
```

抓取失败不等于可以只交摘要 —— 契约不变。

## 边界

- 只支持 DeepSeek 分享链接，不含其他平台的对话导出
- 依赖页面现有 DOM 类名与公开接口结构，平台改版可能失效，届时按上面的退路处理
- 不做增量更新：每次都是整棵目录重建
- 不处理图片、附件等非文本片段

## 常见问题

**Q：能整理别人的分享链接吗？**
只要链接公开可访问、无需登录即可读取，就能抓。注意尊重原作者的内容权利与平台条款。

**Q：会覆盖我已有的笔记吗？**
会 —— `build_vault.js` 重建整个输出目录。请指向空目录或先备份。

**Q：为什么必须跑校验？**
因为「照录」是唯一可验证的承诺。没有校验，改写往往发生在标点、列表符号、代码块缩进这些肉眼看不出但语义会变的地方。

**Q：输出只能给 Obsidian 用吗？**
frontmatter 和 callout 是 Obsidian 语法，其他工具能读但会显示成普通文本 / 元数据。双链 `[[...]]` 在别的工具里没有链接效果。

## 许可证

Apache License 2.0，见 [LICENSE](LICENSE)。

英文版说明见 [README.en.md](README.en.md)。

---

## English Overview

**DeepSeek Extractor** converts a `chat.deepseek.com` share link into an Obsidian vault — split by topic, one note per topic, with the original text preserved verbatim (no summarizing, no rewriting).

**How it works**

1. `fetch_share.js` — pulls the full conversation, including the model's reasoning, from the public share API (no login required)
2. `build_vault.js` — splits it into topics using a human-edited `topics.json`, then writes the vault: frontmatter, callouts, wikilinks, and a MOC index
3. `verify_vault.js` — asserts every fragment appears verbatim in its topic note; anything rewritten or truncated fails the run

**Requirements** — Node.js 18+ (standard library only, no dependencies) and an agent that can run commands and write files.

**Quick start**

```bash
node scripts/en/fetch_share.js https://chat.deepseek.com/share/xxxxxxxx ./tmp/share.json
node scripts/en/build_vault.js ./tmp/share.json ./out
# edit ./out/topics.draft.json, then:
node scripts/en/build_vault.js ./tmp/share.json ./out ./out/topics.draft.json
node scripts/en/verify_vault.js ./tmp/share.json ./out ./out/topics.draft.json   # must print ALL OK
```

For chat-only agents, paste `DEEPSEEK-EXTRACTOR.en.md` as the system prompt — it is a single-file, platform-agnostic version with all three scripts embedded.

**Notes** — `build_vault.js` wipes and rebuilds the output directory. Only DeepSeek share links are supported. The UI watermark is intentionally omitted per message and explained once in the index.
