> Read in: **[简体中文](./DEEPSEEK-EXTRACTOR.md)** · [English](./DEEPSEEK-EXTRACTOR.en.md)
# DeepSeek 分享对话 → Obsidian 文件树 · 可迁移指令包

> 来源：`deepseek-extractor` 技能（Trae 项目技能）的可移植导出
> 兼容性：纯 Markdown，不含 YAML frontmatter、不含任何平台专有字段或钩子。可整篇作为系统提示、规则文件（AGENTS.md / CLAUDE.md / `.cursor/rules` / GEMINI.md）、或对话首条消息交给任意 Agent 使用。
> 运行环境：Node.js 18+。三个脚本仅用标准库，无需 `npm install`。

## 何时启用

用户给出 `https://chat.deepseek.com/share/<id>` 形式的分享链接，并要求读取 / 保存 / 整理其中全部文字时启用。

不适用于其他对话平台（Claude、ChatGPT、Kimi 等）的分享链接。

## 任务目标

把 `https://chat.deepseek.com/share/<id>` 分享对话 100% 落成 Obsidian 文件树：按主题一文件、正文逐字照录、双链互通。

## 一、输出契约（先定死，不要临时发挥）

- 一个主题一个 `.md`；正文 = 原文照录，禁止摘要、改写、合并轮次。
- 根目录放 `00 总览.md` 作为 MOC（主题地图 + 导览 + 文件树 + 关键词）。
- 每篇 frontmatter 固定字段：`title`、`aliases`、`type: 对话主题`、`series`、`order`、`source`、`source_title`、`message_range`、`collected`、`tags`、`related`。
- 用户原话放 `> [!question] 用户`；AI 思考过程放 `> [!quote]- AI 思考过程（点击展开）` 折叠 callout；AI 正文按原样落地，仅整体降一级标题以适配层级。
- 平台水印（`This response is AI-generated, for reference only.`）属界面提示，不逐条收录，在总览中说明一次。

## 二、执行流程

### 步骤 1 抓取原文

```bash
node scripts/cn/fetch_share.js <share_url_or_id> <tmp>/share.json
```

脚本走公开接口 `https://chat.deepseek.com/api/v0/share/content?share_id=<id>`，无需登录。成功会打印消息数、片段数、总字数。

接口不可用时的退路见第五节。

### 步骤 2 划主题（这一步必须由你判断）

```bash
node scripts/cn/build_vault.js <share.json> <outDir>
```

没给 `topics.json` 时脚本会生成 `<outDir>/topics.draft.json` 草稿（按轮次切分、标题为自动猜测）。读一遍 `share.json` 的每轮问答，编辑该文件后重新生成。

规则：

- 一轮问答即一个主题；若某轮回复本身已是一份成篇文档（设计文档、报告），该轮独立成文件，标题用它自带的一级标题。
- 标题用内容实质命名，不要出现「第 N 轮」「对话整理」这类空壳词。
- 一级目录 3–5 个，按概念层级推进，例如「范式 → 机制/融合 → 场景 → 产出文档」；每个目录 2–4 篇。
- `desc` 一句话点题，必须能在该轮 AI 原文里找到对应表述，不要凭空归纳。
- 文件名 = 两位序号 + 空格 + 主题名；去掉 `/ \ : * ? " < > |`。
- `tags` 与全局 `keywords` 从原文高频概念里取，不要造词。

### 步骤 3 生成文件树

```bash
node scripts/cn/build_vault.js <share.json> <outDir> <topics.json>
```

脚本会重建 `outDir`（已存在则先清空，交付前先确认目录里没有用户自己的文件）。

### 步骤 4 逐字校验（必做，不通过不交付）

```bash
node scripts/cn/verify_vault.js <share.json> <outDir> <topics.json>
```

必须输出 `ALL OK`。出现 `MISS` 说明有片段被改写、截断或漏放，修好再交付。

### 步骤 5 交付

- 报告能否读取、消息数、总字数、文件树。
- 给出 `00 总览.md` 的入口链接（支持 `computer://` 的环境用 `computer://` 绝对路径）。
- 主动说明哪些内容是整理性文字（总览里的要点、导航），哪些是原文。

## 三、topics.json 结构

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
        { "no": "01", "file": "01 输入分层与手势的生态位", "title": "输入分层与手势的生态位",
          "tags": ["输入范式"], "desc": "……", "msgs": [0, 1] }
      ]
    }
  ]
}
```

`msgs` 是闭区间消息序号，覆盖该主题全部消息；一段多轮追问可合成一个主题。

## 四、脚本（内嵌，三个）

若运行环境可直接写文件，把下面三段分别存为 `scripts/cn/fetch_share.js`、`scripts/cn/build_vault.js`、`scripts/cn/verify_vault.js`；若只能对话（无法建文件），则改为在临时目录逐个写出后执行。

### scripts/cn/fetch_share.js

```js
#!/usr/bin/env node
// 用法: node fetch_share.js <share_url_or_id> <out.json>
// 从 DeepSeek 公开分享接口抓取完整对话（含思考过程），落盘为 JSON。
const https = require('https');
const fs = require('fs');
const path = require('path');

const [, , input, outPath] = process.argv;
if (!input || !outPath) {
  console.error('用法: node fetch_share.js <share_url_or_id> <out.json>');
  process.exit(1);
}

const cleaned = String(input).trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
const m = /([0-9A-Za-z_-]+)$/.exec(cleaned);
if (!m) {
  console.error('无法从输入中解析 share_id: ' + input);
  process.exit(1);
}
const shareId = m[1];

const url = 'https://chat.deepseek.com/api/v0/share/content?share_id=' + encodeURIComponent(shareId);
const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Referer': 'https://chat.deepseek.com/',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9'
};

function get(u, redirects) {
  return new Promise((resolve, reject) => {
    https.get(u, { headers }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        resolve(get(new URL(res.headers.location, u).toString(), redirects - 1));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

(async () => {
  let res;
  try {
    res = await get(url, 3);
  } catch (e) {
    console.error('网络请求失败: ' + e.message);
    process.exit(2);
  }
  if (res.status !== 200) {
    console.error('HTTP ' + res.status + '，接口未正常返回。可改用浏览器打开分享页，从 .ds-message 节点取文本。');
    process.exit(2);
  }

  let json;
  try {
    json = JSON.parse(res.body);
  } catch (e) {
    console.error('返回不是合法 JSON，可能是风控页。前 200 字符:\n' + res.body.slice(0, 200));
    process.exit(2);
  }

  const bd = json && json.data && json.data.biz_data;
  if (!bd || !Array.isArray(bd.messages) || bd.messages.length === 0) {
    console.error('接口未返回消息，code=' + (json && json.code) + ' msg=' + (json && json.msg));
    process.exit(2);
  }

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(json), 'utf8');

  const metaPath = path.resolve(outPath).replace(/\.json$/i, '') + '.meta.json';
  fs.writeFileSync(metaPath, JSON.stringify({
    share_id: shareId,
    url: 'https://chat.deepseek.com/share/' + shareId,
    fetched_at: new Date().toISOString(),
    title: bd.title || 'Shared Conversation',
    messages: bd.messages.length
  }, null, 2), 'utf8');

  const msgs = bd.messages;
  let frags = 0;
  let chars = 0;
  const roles = { USER: 0, ASSISTANT: 0 };
  msgs.forEach((msg) => {
    if (roles[msg.role] !== undefined) roles[msg.role]++;
    (msg.fragments || []).forEach((f) => {
      frags++;
      chars += (f.content || '').length;
    });
  });

  console.log('share_id: ' + shareId);
  console.log('消息数: ' + msgs.length + '（用户 ' + roles.USER + ' / AI ' + roles.ASSISTANT + '）');
  console.log('片段数: ' + frags + '，总字数: ' + chars);
  console.log('已写入: ' + path.resolve(outPath));
  console.log('元信息: ' + metaPath);
})().catch((e) => {
  console.error('未知错误: ' + (e && e.message));
  process.exit(2);
});
```

### scripts/cn/build_vault.js

```js
#!/usr/bin/env node
// 用法:
//   node build_vault.js <share.json> <outDir>                  # 生成 topics.draft.json 草稿
//   node build_vault.js <share.json> <outDir> <topics.json>    # 按主题生成 Obsidian 文件树
const fs = require('fs');
const path = require('path');

const [, , jsonPath, outRoot, topicsPath] = process.argv;
if (!jsonPath || !outRoot) {
  console.error('用法: node build_vault.js <share.json> <outDir> [topics.json]');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const bd = raw && raw.data && raw.data.biz_data;
if (!bd || !Array.isArray(bd.messages)) {
  console.error('share.json 结构异常，缺少 data.biz_data.messages');
  process.exit(1);
}
const msgs = bd.messages;

// fetch_share.js 落盘的元信息（可选）
let meta = {};
try {
  const metaPath = path.resolve(jsonPath).replace(/\.json$/i, '') + '.meta.json';
  if (fs.existsSync(metaPath)) meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
} catch (e) { meta = {}; }

const pad2 = (n) => String(n).padStart(2, '0');
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '·').replace(/\s+/g, ' ').trim();

// 草稿标题：去掉「1. 」「一、」「（一）」等序号与强调标记
function cleanTitle(s) {
  return oneLine(s)
    .replace(/^\s*(第?\s*[0-9一二三四五六七八九十]+\s*[.、)）:：]\s*)+/, '')
    .replace(/^\s*[（(]\s*[0-9一二三四五六七八九十]+\s*[)）]\s*/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/[：:；;，,、\s]+$/, '')
    .trim();
}

function frag(m, type) {
  const f = (m.fragments || []).find((x) => x.type === type);
  return f ? f.content : '';
}

// 正文标题整体降一级，避免与文件结构抢层级；代码块内部不动
function demote(md) {
  let inFence = false;
  return md.split('\n').map((line) => {
    if (/^\s*```/.test(line)) { inFence = !inFence; return line; }
    if (!inFence && /^#{1,5}\s/.test(line)) return '#' + line;
    return line;
  }).join('\n');
}

function callout(text, kind, title, fold) {
  const head = '> [!' + kind + ']' + (fold ? '-' : '') + ' ' + title;
  const body = text.split('\n').map((l) => (l.trim() === '' ? '>' : '> ' + l)).join('\n');
  return head + '\n' + body;
}

// ---------- 无 topics.json：产出草稿 ----------
function buildDraft() {
  const userIdx = msgs.map((m, i) => (m.role === 'USER' ? i : -1)).filter((i) => i >= 0);
  const ranges = [];
  if (userIdx.length === 0) {
    ranges.push([0, msgs.length - 1]);
  } else {
    if (userIdx[0] > 0) ranges.push([0, userIdx[0] - 1]);
    userIdx.forEach((start, n) => {
      const end = n + 1 < userIdx.length ? userIdx[n + 1] - 1 : msgs.length - 1;
      ranges.push([start, end]);
    });
  }

  const topics = ranges.map(([s, e], n) => {
    const question = oneLine(frag(msgs[s], 'REQUEST'));
    let answer = '';
    for (let i = s; i <= e; i++) {
      const r = frag(msgs[i], 'RESPONSE');
      if (r) { answer = r; break; }
    }
    const heading = /^#+\s+(.+)$/m.exec(answer);
    let title = heading ? cleanTitle(heading[1]) : '';
    if (!title) {
      const firstSentence = (answer.split(/[。！？\n]/)[0] || question).trim();
      title = cleanTitle(firstSentence).slice(0, 16);
    }
    title = safeName(title) || '主题 ' + pad2(n + 1);
    const desc = oneLine(answer).slice(0, 80);
    return {
      no: pad2(n + 1),
      file: pad2(n + 1) + ' ' + title,
      title: title,
      tags: [],
      desc: desc,
      msgs: [s, e]
    };
  });

  const draft = {
    series: 'DeepSeek 对话',
    source_url: meta.url || '',
    collected: new Date().toISOString().slice(0, 10),
    base_tags: ['AI对话整理'],
    keywords: [],
    folders: [{ name: '01 主题', topics: topics }]
  };

  fs.mkdirSync(outRoot, { recursive: true });
  const draftPath = path.join(outRoot, 'topics.draft.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2), 'utf8');
  console.log('已生成草稿: ' + draftPath);
  console.log('待办: 修正 series / source_url / 目录分组 / 每篇 title、tags、desc，然后重跑本脚本并传入该 JSON。');
  console.log('轮次数: ' + ranges.length);
}

if (!topicsPath) {
  buildDraft();
  process.exit(0);
}

// ---------- 按 topics.json 生成 ----------
const cfg = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));
const series = cfg.series || 'DeepSeek 对话';
const sourceUrl = cfg.source_url || meta.url || '';
const collected = cfg.collected || new Date().toISOString().slice(0, 10);
const baseTags = cfg.base_tags || ['AI对话整理'];
const keywords = cfg.keywords || [];
const folders = cfg.folders || [];
const flat = [];
folders.forEach((f) => (f.topics || []).forEach((t) => flat.push({ ...t, folder: f.name })));
if (flat.length === 0) {
  console.error('topics.json 里没有任何主题（folders[].topics 为空）');
  process.exit(1);
}

const dup = {};
flat.forEach((t) => { dup[t.file] = (dup[t.file] || 0) + 1; });
const duplicated = Object.keys(dup).filter((k) => dup[k] > 1);
if (duplicated.length) {
  console.error('文件名重复，Obsidian 双链会串味: ' + duplicated.join(', '));
  process.exit(1);
}

const fm = (lines) => '---\n' + lines.join('\n') + '\n---\n\n';
const q = (s) => '"' + String(s).replace(/"/g, '\\"') + '"';

if (fs.existsSync(outRoot)) fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(outRoot, { recursive: true });

let totalChars = 0;

flat.forEach((t, idx) => {
  const prev = flat[idx - 1];
  const next = flat[idx + 1];
  const dir = path.join(outRoot, safeName(t.folder));
  fs.mkdirSync(dir, { recursive: true });

  const range = t.msgs || [0, msgs.length - 1];
  const inRange = msgs.slice(range[0], range[1] + 1);
  const userMsgs = inRange.filter((m) => m.role === 'USER');
  const aiMsgs = inRange.filter((m) => m.role === 'ASSISTANT');

  const nav = ['[[00 总览]]'];
  if (prev) nav.push('← [[' + prev.file + ']]');
  if (next) nav.push('→ [[' + next.file + ']]');

  let out = '';
  out += fm([
    'title: ' + q(t.title || t.file),
    'aliases:',
    '  - ' + q('第 ' + t.no + ' 主题：' + (t.title || t.file)),
    'type: 对话主题',
    'series: ' + q(series),
    'order: ' + (parseInt(String(t.no).replace(/\D/g, ''), 10) || 0),
    'source: ' + q(sourceUrl),
    'source_title: ' + q(bd.title || 'Shared Conversation'),
    'message_range: [' + range[0] + ', ' + range[1] + ']',
    'collected: ' + collected,
    'tags:',
    ...baseTags.concat(t.tags || []).map((x) => '  - ' + x),
    'related:',
    ...flat.filter((x) => x.file !== t.file).map((x) => '  - "[[' + x.file + ']]"')
  ]);

  out += '# ' + t.no + ' ' + (t.title || t.file) + '\n\n';
  if (t.desc) {
    out += '> [!abstract] 主题定位\n';
    out += '> ' + t.desc + '\n';
    out += '>\n';
    out += '> 导航：' + nav.join(' ｜ ') + '\n\n';
  } else {
    out += '> [!abstract] 导航\n';
    out += '> ' + nav.join(' ｜ ') + '\n\n';
  }

  out += '## 提问（用户原话）\n\n';
  userMsgs.forEach((m) => {
    const text = frag(m, 'REQUEST').trim();
    if (text) out += callout(text, 'question', '用户', false) + '\n\n';
    totalChars += text.length;
  });

  out += '## 回答（AI 原文）\n\n';
  const blocks = [];
  aiMsgs.forEach((m) => {
    const think = frag(m, 'THINK').trim();
    const answer = frag(m, 'RESPONSE').trim();
    totalChars += think.length + answer.length;
    let block = '';
    if (think) block += callout(think, 'quote', 'AI 思考过程（点击展开）', true) + '\n\n';
    if (answer) block += demote(answer);
    if (block.trim()) blocks.push(block);
  });
  out += blocks.join('\n\n---\n\n') + '\n\n';

  out += '---\n\n';
  out += '*文本来源：DeepSeek 分享对话（' + (bd.title || 'Shared Conversation') + '）第 ' +
    (range[0] + 1) + '–' + (range[1] + 1) + ' 条消息，正文照录未改写。*\n';
  if (sourceUrl) out += '*链接：' + sourceUrl + '*\n';

  fs.writeFileSync(path.join(dir, safeName(t.file) + '.md'), out, 'utf8');
});

// ---------- 00 总览 ----------
let idxMd = '';
idxMd += fm([
  'title: ' + q('00 总览 · ' + series),
  'aliases:',
  '  - ' + q(series + '总览'),
  '  - ' + q(series + ' MOC'),
  'type: MOC',
  'series: ' + q(series),
  'order: 0',
  'source: ' + q(sourceUrl),
  'collected: ' + collected,
  'messages: ' + msgs.length,
  'tags:',
  ...['MOC'].concat(baseTags).map((x) => '  - ' + x)
]);

idxMd += '# 00 总览 · ' + series + '\n\n';
idxMd += '> [!info] 关于这份笔记\n';
idxMd += '> 来源：DeepSeek 分享对话（`' + (bd.title || 'Shared Conversation') + '`）\n';
if (sourceUrl) idxMd += '> 链接：[' + sourceUrl + '](' + sourceUrl + ')\n';
idxMd += '> 结构：' + flat.length + ' 个主题文件，分 ' + folders.length + ' 个目录\n';
idxMd += '> 内容：正文为原文照录（提问 = 用户原话，回答 = AI 回复原文，AI 思考过程收在折叠 callout 中），未作改写\n';
idxMd += '> 说明：原页面每条回答末尾的平台水印属界面提示，未逐条收录\n\n';

idxMd += '## 主题地图\n\n';
idxMd += '| # | 主题 | 所在目录 |\n|---|---|---|\n';
flat.forEach((t) => { idxMd += '| ' + t.no + ' | [[' + t.file + ']] | ' + t.folder + ' |\n'; });
idxMd += '\n';

idxMd += '## 逐主题导览\n\n';
flat.forEach((t) => {
  const range = t.msgs || [0, msgs.length - 1];
  const question = oneLine(frag(msgs[range[0]], 'REQUEST'));
  idxMd += '### ' + t.no + ' [[' + t.file + ']]\n\n';
  idxMd += '- 目录：`' + t.folder + '/`\n';
  if (t.desc) idxMd += '- 要点：' + t.desc + '\n';
  if (question) idxMd += '- 提问摘要：' + question.slice(0, 60) + '……\n';
  idxMd += '\n';
});

idxMd += '## 文件树\n\n```text\n' + series + '/\n├── 00 总览.md\n';
folders.forEach((f, fi) => {
  const isLastFolder = fi === folders.length - 1;
  idxMd += (isLastFolder ? '└── ' : '├── ') + f.name + '/\n';
  const ts = f.topics || [];
  ts.forEach((t, ti) => {
    const prefix = isLastFolder ? '    ' : '│   ';
    idxMd += prefix + (ti === ts.length - 1 ? '└── ' : '├── ') + t.file + '.md\n';
  });
});
idxMd += '```\n\n';

if (keywords.length) {
  idxMd += '## 关键词\n\n' + keywords.join(' ') + '\n\n';
}

idxMd += '---\n\n';
idxMd += '*整理时间：' + collected + '，全部正文来自上方链接，可逐条对照。*\n';

fs.writeFileSync(path.join(outRoot, '00 总览.md'), idxMd, 'utf8');

console.log('已生成: ' + path.resolve(outRoot));
console.log('主题 ' + flat.length + ' 个 / 目录 ' + folders.length + ' 个 / 目录文件 ' + (flat.length + 1) + ' 个');
console.log('原文合计字符: ' + totalChars);
```

### scripts/cn/verify_vault.js

```js
#!/usr/bin/env node
// 用法: node verify_vault.js <share.json> <outDir> <topics.json>
// 逐个片段断言：原文必须逐字出现在对应主题文件里（允许 callout 前缀与标题降级差异）。
const fs = require('fs');
const path = require('path');

const [, , jsonPath, outRoot, topicsPath] = process.argv;
if (!jsonPath || !outRoot || !topicsPath) {
  console.error('用法: node verify_vault.js <share.json> <outDir> <topics.json>');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const msgs = raw.data.biz_data.messages;
const cfg = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '·').replace(/\s+/g, ' ').trim();

function norm(s) {
  return String(s || '').split('\n')
    .map((l) => l
      .replace(/^(>\s?)+/, '')          // callout / 引用前缀
      .replace(/^#{1,6}\s*/, '')        // 标题标记（含降级后多出的一层）
      .replace(/\s+/g, ' ')
      .trim())
    .filter((l) => l !== '')
    .join('\n');
}

function frag(m, type) {
  const f = (m.fragments || []).find((x) => x.type === type);
  return f ? f.content : '';
}

const flat = [];
(cfg.folders || []).forEach((f) => (f.topics || []).forEach((t) => flat.push({ ...t, folder: f.name })));

let checked = 0;
let missing = 0;

flat.forEach((t) => {
  const filePath = path.join(outRoot, safeName(t.folder), safeName(t.file) + '.md');
  if (!fs.existsSync(filePath)) {
    console.log('MISS 文件不存在: ' + filePath);
    missing++;
    return;
  }
  const fileNorm = norm(fs.readFileSync(filePath, 'utf8'));
  const range = t.msgs || [0, msgs.length - 1];

  for (let i = range[0]; i <= range[1]; i++) {
    const m = msgs[i];
    if (!m) continue;
    const parts = m.role === 'USER'
      ? [['REQUEST', frag(m, 'REQUEST')]]
      : [['THINK', frag(m, 'THINK')], ['RESPONSE', frag(m, 'RESPONSE')]];

    parts.forEach(([name, text]) => {
      const n = norm(text);
      if (!n) return;
      checked++;
      if (!fileNorm.includes(n)) {
        missing++;
        console.log('MISS ' + path.basename(filePath) + ' :: 消息 ' + i + ' ' + name + '（' + n.length + ' 字符）');
      }
    });
  }
});

if (missing === 0) {
  console.log('ALL OK ' + flat.length + '/' + flat.length + ' 个主题文件，' + checked + ' 个片段逐字一致');
} else {
  console.log('FAILED：' + missing + ' 处不一致 / 缺失，共检查 ' + checked + ' 个片段');
  process.exit(1);
}
```

## 五、抓取失败时的退路

若接口不可用（HTTP 非 200、返回非 JSON、风控页、`code` 报错）：

用浏览器打开分享页面，从 `.ds-message` 节点取文本（AI 正文在 `.ds-assistant-message-main-content`，思考过程在 `.ds-think-content`），组装成与 `share.json` 等价的结构：

```json
{ "data": { "biz_data": { "title": "…", "messages": [ { "role": "USER", "fragments": [ { "type": "REQUEST", "content": "…" } ] }, { "role": "ASSISTANT", "fragments": [ { "type": "THINK", "content": "…" }, { "type": "RESPONSE", "content": "…" } ] } ] } } }
```

仍按同样契约落盘，之后照常执行步骤 2–4。不要因为抓取失败就只交付摘要。

## 六、不要做

- 不要只给摘要或粘贴在对话里；用户要的是文件树。
- 不要丢弃思考过程，也不要把它混进正文。
- 不要在未确认时覆盖用户已有目录或同名笔记。
- 不要把自动推测的标题当作原文结论汇报。

## 七、落地方式（按 Agent 工具选一种）

| 场景 | 做法 |
|---|---|
| 具备文件读写 + Shell 的编码 Agent（Claude Code、Cursor、Cline、Codex CLI、Gemini CLI、Trae 等） | 把本文件放到仓库根目录或 `.agent/` 下命名为 `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` 等，或直接在会话中说明「按 AGENTS.md 中的 DeepSeek 提取流程执行」 |
| 只能对话、不能建文件的 Web Agent | 整篇内容作为首条系统提示或首条消息粘贴；让它在临时目录写出三个脚本后再运行（或改用浏览器退路 + 手工落盘） |
| 支持自定义指令/规则的产品 | 粘贴进「自定义指令」「项目规则」「系统提示」文本框，保留全部章节 |
| 多技能路由型 Agent | 保留本文件的「何时启用」段作为触发条件，其余作为执行体 |

## 八、交付前自检清单

- [ ] `verify_vault.js` 输出 `ALL OK`
- [ ] 主题数 = 轮次数（或已说明哪些轮次被合并、为什么）
- [ ] 每篇都有完整 frontmatter 且 `msgs` 区间覆盖该主题全部消息
- [ ] `00 总览.md` 含主题地图、逐主题导览、文件树、关键词
- [ ] `outDir` 重建前已确认无用户自有文件
- [ ] 汇报中区分「原文」与「整理性文字」
