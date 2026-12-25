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
