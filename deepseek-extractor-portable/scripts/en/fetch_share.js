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
