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
