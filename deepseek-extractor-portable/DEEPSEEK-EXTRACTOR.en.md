> Read in: [简体中文](./DEEPSEEK-EXTRACTOR.md) · **[English](./DEEPSEEK-EXTRACTOR.en.md)**
# DeepSeek Share-Link Extractor · Portable Instruction Pack

> Origin: the `deepseek-extractor` agent skill, repackaged as a platform-neutral instruction set.
> Compatibility: plain Markdown — no YAML frontmatter, no vendor-specific fields, no hooks. Paste it as a system prompt, drop it in as `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` / `.cursor/rules`, or send it as the first message of a conversation.
> Runtime: Node.js 18+. The three scripts use only the standard library — no `npm install`.

**Language note:** this is the English variant. Its scripts live in `scripts/en/` and emit English scaffolding (`00 Overview.md`, English section headings and callout labels). The Chinese variant is [DEEPSEEK-EXTRACTOR.md](./DEEPSEEK-EXTRACTOR.md) with scripts in `scripts/cn/`. Both are functionally identical apart from the output language.

## When to use

The user supplies a share link of the form `https://chat.deepseek.com/share/<id>` and asks to read, save, or organize all of its text.

Not applicable to share links from other chat platforms (Claude, ChatGPT, Kimi, etc.).

## Goal

Convert a `https://chat.deepseek.com/share/<id>` conversation into an Obsidian vault, 100% of the text: one file per topic, body transcribed verbatim, fully interlinked.

## 1. Output contract (settle this first, don't improvise)

- One topic, one `.md` file. The body is the source text verbatim — no summarizing, no rewriting, no merging of turns.
- An index file named `00 Overview.md` at the root, acting as a MOC (topic map + guided index + file tree + keywords).
- Fixed frontmatter fields on every note: `title`, `aliases`, `type: conversation-topic`, `series`, `order`, `source`, `source_title`, `message_range`, `collected`, `tags`, `related`.
- The user's exact words go in a `> [!question] User` callout. The model's reasoning goes in a collapsed `> [!quote]- AI reasoning (click to expand)` callout. The answer body lands as-is, with every heading demoted one level to fit the file hierarchy.
- The platform watermark (`This response is AI-generated, for reference only.`) is a UI artifact. Do not copy it per message; disclose it once in the index.

## 2. Workflow

### Step 1 — Fetch the source text

```bash
node scripts/en/fetch_share.js <share_url_or_id> <tmp>/share.json
```

The script calls the public endpoint `https://chat.deepseek.com/api/v0/share/content?share_id=<id>`; no login required. On success it prints the message count, fragment count, and total character count.

If the endpoint is unavailable, see section 5.

### Step 2 — Split into topics (this step is your judgment call)

```bash
node scripts/en/build_vault.js <share.json> <outDir>
```

Without a `topics.json`, the script writes a draft to `<outDir>/topics.draft.json` (split by turn, titles guessed automatically). Read every Q&A turn in `share.json`, edit the draft, then regenerate.

Rules:

- One Q&A turn is one topic. If a reply is already a standalone document (a design doc, a report), it becomes its own file, titled with its own top-level heading.
- Titles name the substance — never placeholders like "Turn N" or "Conversation notes".
- Three to five top-level folders, advancing through conceptual layers, e.g. "paradigm → mechanism/fusion → scenarios → deliverables"; two to four notes per folder.
- `desc` is a one-line summary that must be traceable to a phrase in that turn's reply — do not invent it.
- Filename = two-digit order + space + topic name, with `/ \ : * ? " < > |` stripped.
- `tags` and global `keywords` come from recurring concepts in the source text — do not coin new terms.

### Step 3 — Build the vault

```bash
node scripts/en/build_vault.js <share.json> <outDir> <topics.json>
```

The script rebuilds `outDir` (an existing directory is deleted first — confirm it holds no files of your own before delivery).

### Step 4 — Verify verbatim integrity (mandatory; no pass, no delivery)

```bash
node scripts/en/verify_vault.js <share.json> <outDir> <topics.json>
```

It must print `ALL OK`. A `MISS` line means a fragment was rewritten, truncated, or misplaced — fix it before delivering.

### Step 5 — Deliver

- Report whether the fetch succeeded, the message count, the total character count, and the file tree.
- Link to `00 Overview.md` as the entry point (use a `computer://` absolute path where the environment supports it).
- State plainly which parts are editorial (summaries and navigation in the index) and which are original text.

## 3. topics.json

```json
{
  "series": "Gesture and spatial input",
  "source_url": "https://chat.deepseek.com/share/<id>",
  "collected": "2026-12-25",
  "base_tags": ["gesture-input", "conversation-notes"],
  "keywords": ["#gesture-input", "#multimodal"],
  "folders": [
    {
      "name": "01 Input paradigms",
      "topics": [
        {
          "no": "01",
          "file": "01 Input layering and gesture's niche",
          "title": "Input layering and gesture's niche",
          "tags": ["input-paradigm"],
          "desc": "...",
          "msgs": [0, 1]
        }
      ]
    }
  ]
}
```

`msgs` is an inclusive message index range covering every message of that topic; a multi-turn follow-up may be merged into one topic.

## 4. Scripts (three, embedded)

If the runtime can write files, save the three blocks below as `scripts/en/fetch_share.js`, `scripts/en/build_vault.js`, and `scripts/en/verify_vault.js`. If it can only converse, write them to a temporary directory one at a time and run them there.

### scripts/en/fetch_share.js

```js
#!/usr/bin/env node
// Usage: node fetch_share.js <share_url_or_id> <out.json>
// Fetch a complete DeepSeek shared conversation (including the reasoning trace) and save it as JSON.
const https = require('https');
const fs = require('fs');
const path = require('path');

const [, , input, outPath] = process.argv;
if (!input || !outPath) {
  console.error('Usage: node fetch_share.js <share_url_or_id> <out.json>');
  process.exit(1);
}

const cleaned = String(input).trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
const m = /([0-9A-Za-z_-]+)$/.exec(cleaned);
if (!m) {
  console.error('Could not parse a share_id from: ' + input);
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
    console.error('Network request failed: ' + e.message);
    process.exit(2);
  }
  if (res.status !== 200) {
    console.error('HTTP ' + res.status + ': the endpoint did not respond normally. Fall back to opening the share page in a browser and reading text from .ds-message nodes.');
    process.exit(2);
  }

  let json;
  try {
    json = JSON.parse(res.body);
  } catch (e) {
    console.error('Response is not valid JSON, possibly a risk-control page. First 200 characters:\n' + res.body.slice(0, 200));
    process.exit(2);
  }

  const bd = json && json.data && json.data.biz_data;
  if (!bd || !Array.isArray(bd.messages) || bd.messages.length === 0) {
    console.error('The endpoint returned no messages, code=' + (json && json.code) + ' msg=' + (json && json.msg));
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
  console.log('messages: ' + msgs.length + ' (user ' + roles.USER + ' / assistant ' + roles.ASSISTANT + ')');
  console.log('fragments: ' + frags + ', characters: ' + chars);
  console.log('written: ' + path.resolve(outPath));
  console.log('metadata: ' + metaPath);
})().catch((e) => {
  console.error('Unexpected error: ' + (e && e.message));
  process.exit(2);
});
```


### scripts/en/build_vault.js

```js
#!/usr/bin/env node
// Usage:
//   node build_vault.js <share.json> <outDir>                  # write a topics.draft.json
//   node build_vault.js <share.json> <outDir> <topics.json>    # build the Obsidian vault by topic
const fs = require('fs');
const path = require('path');

const [, , jsonPath, outRoot, topicsPath] = process.argv;
if (!jsonPath || !outRoot) {
  console.error('Usage: node build_vault.js <share.json> <outDir> [topics.json]');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const bd = raw && raw.data && raw.data.biz_data;
if (!bd || !Array.isArray(bd.messages)) {
  console.error('share.json is malformed: missing data.biz_data.messages');
  process.exit(1);
}
const msgs = bd.messages;

// Metadata written by fetch_share.js (optional)
let meta = {};
try {
  const metaPath = path.resolve(jsonPath).replace(/\.json$/i, '') + '.meta.json';
  if (fs.existsSync(metaPath)) meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
} catch (e) { meta = {}; }

const pad2 = (n) => String(n).padStart(2, '0');
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '·').replace(/\s+/g, ' ').trim();

// Draft titles: strip "1. ", "一、", "(1)" style numbering and emphasis markers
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

// Demote every heading by one level so body headings don't compete with the file structure.
// Lines inside fenced code blocks are left untouched.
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

// ---------- No topics.json: produce a draft ----------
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
    title = safeName(title) || 'Topic ' + pad2(n + 1);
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
    series: 'DeepSeek Conversation',
    source_url: meta.url || '',
    collected: new Date().toISOString().slice(0, 10),
    base_tags: ['conversation-notes'],
    keywords: [],
    folders: [{ name: '01 Topics', topics: topics }]
  };

  fs.mkdirSync(outRoot, { recursive: true });
  const draftPath = path.join(outRoot, 'topics.draft.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2), 'utf8');
  console.log('Draft written: ' + draftPath);
  console.log('Next: fix series / source_url / folder grouping / each title, tags and desc, then re-run this script with that JSON.');
  console.log('Turns: ' + ranges.length);
}

if (!topicsPath) {
  buildDraft();
  process.exit(0);
}

// ---------- Build from topics.json ----------
const cfg = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));
const series = cfg.series || 'DeepSeek Conversation';
const sourceUrl = cfg.source_url || meta.url || '';
const collected = cfg.collected || new Date().toISOString().slice(0, 10);
const baseTags = cfg.base_tags || ['conversation-notes'];
const keywords = cfg.keywords || [];
const folders = cfg.folders || [];
const flat = [];
folders.forEach((f) => (f.topics || []).forEach((t) => flat.push({ ...t, folder: f.name })));
if (flat.length === 0) {
  console.error('topics.json contains no topics (folders[].topics is empty)');
  process.exit(1);
}

const dup = {};
flat.forEach((t) => { dup[t.file] = (dup[t.file] || 0) + 1; });
const duplicated = Object.keys(dup).filter((k) => dup[k] > 1);
if (duplicated.length) {
  console.error('Duplicate filenames would break Obsidian wikilinks: ' + duplicated.join(', '));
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

  const nav = ['[[00 Overview]]'];
  if (prev) nav.push('← [[' + prev.file + ']]');
  if (next) nav.push('→ [[' + next.file + ']]');

  let out = '';
  out += fm([
    'title: ' + q(t.title || t.file),
    'aliases:',
    '  - ' + q('Topic ' + t.no + ': ' + (t.title || t.file)),
    'type: conversation-topic',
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
    out += '> [!abstract] Topic positioning\n';
    out += '> ' + t.desc + '\n';
    out += '>\n';
    out += '> Navigation: ' + nav.join(' | ') + '\n\n';
  } else {
    out += '> [!abstract] Navigation\n';
    out += '> ' + nav.join(' | ') + '\n\n';
  }

  out += '## Question (verbatim)\n\n';
  userMsgs.forEach((m) => {
    const text = frag(m, 'REQUEST').trim();
    if (text) out += callout(text, 'question', 'User', false) + '\n\n';
    totalChars += text.length;
  });

  out += '## Answer (verbatim)\n\n';
  const blocks = [];
  aiMsgs.forEach((m) => {
    const think = frag(m, 'THINK').trim();
    const answer = frag(m, 'RESPONSE').trim();
    totalChars += think.length + answer.length;
    let block = '';
    if (think) block += callout(think, 'quote', 'AI reasoning (click to expand)', true) + '\n\n';
    if (answer) block += demote(answer);
    if (block.trim()) blocks.push(block);
  });
  out += blocks.join('\n\n---\n\n') + '\n\n';

  out += '---\n\n';
  out += '*Source: DeepSeek shared conversation (' + (bd.title || 'Shared Conversation') + '), messages ' +
    (range[0] + 1) + '–' + (range[1] + 1) + '. Body text transcribed verbatim.*\n';
  if (sourceUrl) out += '*Link: ' + sourceUrl + '*\n';

  fs.writeFileSync(path.join(dir, safeName(t.file) + '.md'), out, 'utf8');
});

// ---------- 00 Overview ----------
let idxMd = '';
idxMd += fm([
  'title: ' + q('00 Overview · ' + series),
  'aliases:',
  '  - ' + q(series + ' overview'),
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

idxMd += '# 00 Overview · ' + series + '\n\n';
idxMd += '> [!info] About this note\n';
idxMd += '> Source: DeepSeek shared conversation (`' + (bd.title || 'Shared Conversation') + '`)\n';
if (sourceUrl) idxMd += '> Link: [' + sourceUrl + '](' + sourceUrl + ')\n';
idxMd += '> Structure: ' + flat.length + ' topic files across ' + folders.length + ' folders\n';
idxMd += '> Content: body text is transcribed verbatim (question = the user\'s exact words, answer = the model\'s reply, reasoning kept in a collapsed callout); nothing was rewritten\n';
idxMd += '> Note: the platform watermark at the end of each answer is a UI artifact and is not reproduced per message\n\n';

idxMd += '## Topic map\n\n';
idxMd += '| # | Topic | Folder |\n|---|---|---|\n';
flat.forEach((t) => { idxMd += '| ' + t.no + ' | [[' + t.file + ']] | ' + t.folder + ' |\n'; });
idxMd += '\n';

idxMd += '## Topic-by-topic guide\n\n';
flat.forEach((t) => {
  const range = t.msgs || [0, msgs.length - 1];
  const question = oneLine(frag(msgs[range[0]], 'REQUEST'));
  idxMd += '### ' + t.no + ' [[' + t.file + ']]\n\n';
  idxMd += '- Folder: `' + t.folder + '/`\n';
  if (t.desc) idxMd += '- Summary: ' + t.desc + '\n';
  if (question) idxMd += '- Question (first 60 characters): ' + question.slice(0, 60) + '…\n';
  idxMd += '\n';
});

idxMd += '## File tree\n\n```text\n' + series + '/\n├── 00 Overview.md\n';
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
  idxMd += '## Keywords\n\n' + keywords.join(' ') + '\n\n';
}

idxMd += '---\n\n';
idxMd += '*Compiled ' + collected + '. All body text comes from the link above and can be checked line by line.*\n';

fs.writeFileSync(path.join(outRoot, '00 Overview.md'), idxMd, 'utf8');

console.log('Output written: ' + path.resolve(outRoot));
console.log(flat.length + ' topics / ' + folders.length + ' folders / ' + (flat.length + 1) + ' files');
console.log('Total source characters: ' + totalChars);
```


### scripts/en/verify_vault.js

```js
#!/usr/bin/env node
// Usage: node verify_vault.js <share.json> <outDir> <topics.json>
// Assert per fragment: the original text must appear verbatim in the corresponding topic file
// (callout prefixes and heading demotion are the only tolerated differences).
const fs = require('fs');
const path = require('path');

const [, , jsonPath, outRoot, topicsPath] = process.argv;
if (!jsonPath || !outRoot || !topicsPath) {
  console.error('Usage: node verify_vault.js <share.json> <outDir> <topics.json>');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const msgs = raw.data.biz_data.messages;
const cfg = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '·').replace(/\s+/g, ' ').trim();

function norm(s) {
  return String(s || '').split('\n')
    .map((l) => l
      .replace(/^(>\s?)+/, '')          // callout / quote prefixes
      .replace(/^#{1,6}\s*/, '')        // heading markers (tolerating the extra demoted level)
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
    console.log('MISS file not found: ' + filePath);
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
        console.log('MISS ' + path.basename(filePath) + ' :: message ' + i + ' ' + name + ' (' + n.length + ' characters)');
      }
    });
  }
});

if (missing === 0) {
  console.log('ALL OK ' + flat.length + '/' + flat.length + ' topic files, ' + checked + ' fragments matched verbatim');
} else {
  console.log('FAILED: ' + missing + ' mismatch(es) / missing fragment(s) out of ' + checked + ' checked');
  process.exit(1);
}
```


## 5. When the fetch fails

If the endpoint is unusable (non-200 status, non-JSON body, risk-control page, or an error `code`):

Open the share page in a browser and read the text from the DOM — the assistant's answer body lives in `.ds-assistant-message-main-content`, the reasoning trace in `.ds-think-content`, and each message container carries `.ds-message`. Assemble a structure equivalent to `share.json`:

```json
{ "data": { "biz_data": { "title": "...", "messages": [ { "role": "USER", "fragments": [ { "type": "REQUEST", "content": "..." } ] }, { "role": "ASSISTANT", "fragments": [ { "type": "THINK", "content": "..." }, { "type": "RESPONSE", "content": "..." } ] } ] } } }
```

Then run steps 2–4 as usual. A failed fetch is not a licence to deliver a summary instead.

## 6. Do not

- Deliver only a summary, or paste the conversation into the chat — the user wants a file tree.
- Discard the reasoning trace, or mix it into the answer body.
- Overwrite an existing user directory or a same-named note without confirmation.
- Report an auto-guessed title as if it were a conclusion from the source.

## 7. Deployment (pick one per agent tool)

| Situation | What to do |
|---|---|
| Coding agent with file + shell access (Claude Code, Cursor, Cline, Codex CLI, Gemini CLI, Trae, …) | Save this file as `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` at the repo root, or point the session at it: "follow the DeepSeek extraction flow in AGENTS.md" |
| Web agent that can chat but not write files | Paste the whole document as the system prompt or first message; have it write the three scripts to a temp directory before running them, or use the browser fallback plus manual file assembly |
| Product with custom instructions / project rules | Paste into the custom-instruction or rule text box, keeping all sections intact |
| Multi-skill routing agent | Keep the "When to use" section as the trigger condition and the rest as the execution body |

## 8. Pre-delivery checklist

- [ ] `verify_vault.js` printed `ALL OK`
- [ ] Topic count equals turn count (or you explained which turns were merged and why)
- [ ] Every note has complete frontmatter and a `msgs` range covering all of its messages
- [ ] `00 Overview.md` contains the topic map, the guided index, the file tree, and keywords
- [ ] `outDir` was confirmed free of user files before being rebuilt
- [ ] The delivery report distinguishes original text from editorial text
