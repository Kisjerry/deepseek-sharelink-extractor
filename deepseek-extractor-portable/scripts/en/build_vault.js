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
