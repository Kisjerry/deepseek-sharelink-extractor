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
