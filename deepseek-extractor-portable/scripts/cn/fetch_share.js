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
