#!/usr/bin/env node
// 腾讯视频 Web API 服务（本地）—— 仅用 Node 内置模块，Node 18+（本机 Node 24）。
// 启动：node server.mjs   然后访问 http://127.0.0.1:8792/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as tx from './lib/tencent.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_INDEX = path.join(__dirname, 'web', 'index.html');

const PORT = Number(process.env.PORT || 8792);
const HOST = '127.0.0.1';

const ROUTES = [
  ['GET', '/api/channels', '频道页列表（匿名）', { page_id: '100101（可选，默认首页）', page_context: '上一页返回的 page_context JSON（可选）', appid: '3000010 | 3000005（可选）' }],
  ['GET', '/api/search', '关键词搜索（匿名）', { keyword: '三体' }],
  ['GET', '/api/hotrank', '热搜榜（匿名）', { page_size: '10（可选）' }],
  ['GET', '/api/video/detail', '视频详情：简介+演员+评分+正片剧集列表+季/章节（匿名）', { cid: '可选', vid: '必填' }],
  ['GET', '/api/video/episodes', '只取剧集/季/章节（匿名）', { cid: '可选', vid: '必填' }],
  ['GET', '/api/play', '播放地址：vinfo_proxy→解密→HLS m3u8；带登录 Cookie 可达 1080P', { cid: '可选', vid: '必填', defn: 'sd|hd|shd|fhd（可选，默认服务端默认；匿名最高 shd）' }],
  ['GET', '/api/definition/auth', '清晰度权限：pay_info_status 1=可播', { vid: '必填', defn: 'fhd' }],
  ['GET', '/api/danmaku', '弹幕（点位+segment，匿名）', { vid: '必填', max_segments: '2（可选）' }],
  ['GET', '/api/history', '观看历史（需登录 Cookie；未登录时上游 ret 15006）', { data_version: '0（可选）', page_context: 'JSON 字符串（可选，翻页用）' }],
  ['GET', '/api/attent/status', '关注状态（匿名可用）', { keys: 'cid_xxx,vid_xxx（逗号分隔）' }],
  ['GET', '/api/following', '关注/订阅列表（需登录 Cookie；未登录时上游 ret 15006）', { page_params: 'JSON 字符串（可选）', page_context: 'JSON 字符串（可选）' }],
  ['GET', '/api/login/qrcode', '生成登录二维码（需要 v.qq.com 页面 Cookie）', {}],
  ['GET', '/api/login/qrcode/status', '轮询二维码状态 0 WAITING 1 PENDING 2 SCANNED 3 CONFIRMED …', { qr_code_id: '必填' }],
  ['POST', '/api/login/qrcode/exchange', '扫码确认后换取 vusession 并合并保存到本机 Cookie', { qr_code_id: '必填（JSON body）' }],
  ['POST', '/api/logout', '退出登录（清除会话 Cookie，保留设备上下文）', {}],
  ['GET', '/api/me', '查看当前本地 Cookie 登录状态与昵称头像（不返回 Cookie 值）', {}],
  ['POST', '/api/cookie', '设置本机 Cookie（body JSON: {"cookie":"..."}）；存 .data/cookie.txt', {}],
];

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 256 * 1024) { req.destroy(); reject(new Error('body too large')); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// 轻量缓存（频道/详情页 xs 等）；TTL 毫秒
const cache = new Map();
function cached(key, ttl, fn) { const e = cache.get(key); if (e && Date.now() - e.t < ttl) return e.v; const v = fn(); cache.set(key, { t: Date.now(), v }); return v; }

async function handle(req, res, url) {
  const p = url.pathname; const q = url.searchParams;
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }); res.end(); return; }

  // 网页版体验站
  if (req.method === 'GET' && (p === '/' || p === '/index.html' || p === '/ui')) {
    try {
      const html = fs.readFileSync(WEB_INDEX);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length, 'Cache-Control': 'no-store' });
      res.end(html);
    } catch {
      sendJson(res, 404, { ok: false, error: 'web/index.html not found' });
    }
    return;
  }

  if (p === '/api' || p === '/api/') {
    return sendJson(res, 200, { name: 'txv-api', description: '腾讯视频 Web API（第三方、本地、个人学习用）', version: '1.1.0', endpoints: ROUTES.map(([m, path, desc, params]) => ({ method: m, path, desc, params })), notes: ['所有 GET 接口返回 {"ok":true,"data":...} 或 {"ok":false,"error":"..."}', 'Cookie：POST /api/cookie {"cookie":"..."}；或环境变量 TXV_COOKIE；或 .data/cookie.txt 自动读取', '匿名可看 + 播放到 720P(shd)；登录 Cookie 可达 1080P(fhd)', '网页版体验站：GET /'] });
  }

  if (req.method === 'POST' && p === '/api/cookie') {
    const text = await readBody(req); let body = {}; try { body = JSON.parse(text || '{}'); } catch { body = { cookie: text }; }
    if (!body.cookie) return sendJson(res, 400, { ok: false, error: 'body JSON {"cookie":"..."} required' });
    try { return sendJson(res, 200, { ok: true, data: tx.setCookie(body.cookie) }); }
    catch (e) { return sendJson(res, 400, { ok: false, error: String(e && e.message || e) }); }
  }

  if (req.method === 'POST' && p === '/api/login/qrcode/exchange') {
    let body = {}; try { body = JSON.parse(await readBody(req) || '{}'); } catch { body = {}; }
    const id = String(body.qr_code_id || '').trim();
    if (!id) return sendJson(res, 400, { ok: false, error: 'qr_code_id required' });
    const r = await tx.qrCodeLoginById(id);
    return sendJson(res, 200, { ok: true, data: r });
  }

  if (req.method === 'POST' && p === '/api/logout') {
    return sendJson(res, 200, { ok: true, data: tx.logout() });
  }

  if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method not allowed' });

  if (p === '/api/me') return sendJson(res, 200, { ok: true, data: tx.me() });

  if (p === '/api/channels') {
    const pageId = q.get('page_id') || '100101';
    let ctxt = null; const c = q.get('page_context'); if (c) { try { ctxt = JSON.parse(c); } catch { return sendJson(res, 400, { ok: false, error: 'page_context must be JSON' }); } }
    const d = await tx.channel({ pageId, pageContext: ctxt, appid: q.get('appid') || '3000010' });
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/search') {
    const d = await tx.search(q.get('keyword') || q.get('q') || '');
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/hotrank') {
    const d = await tx.hotrank({ pageNum: q.get('page_num') || 0, pageSize: q.get('page_size') || 10 });
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/video/detail' || p === '/api/video/episodes') {
    const cid = q.get('cid') || '', vid = q.get('vid') || '';
    if (!vid) return sendJson(res, 400, { ok: false, error: 'vid required' });
    const full = cached('detail:' + cid + ':' + vid, 5 * 60 * 1000, () => tx.detail({ cid, vid }));
    const d = await full; const out = { ...d }; delete out._page;
    if (p === '/api/video/episodes') return sendJson(res, 200, { ok: true, data: { cid: out.cid, vid: out.vid, title: out.title, episodeAll: out.episodeAll, episodes: out.episodes, seasons: out.seasons, sections: out.sections } });
    return sendJson(res, 200, { ok: true, data: out });
  }

  if (p === '/api/play') {
    const cid = q.get('cid') || '', vid = q.get('vid') || '', defn = q.get('defn') || '';
    if (!vid) return sendJson(res, 400, { ok: false, error: 'vid required' });
    const d = await tx.play({ cid, vid, defn });
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/definition/auth') {
    const vid = q.get('vid') || ''; if (!vid) return sendJson(res, 400, { ok: false, error: 'vid required' });
    const d = await tx.definitionAuth({ vid, defn: q.get('defn') || 'fhd' });
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/danmaku') {
    const vid = q.get('vid') || ''; if (!vid) return sendJson(res, 400, { ok: false, error: 'vid required' });
    const d = await tx.danmaku({ vid, maxSegments: q.get('max_segments') || 2 });
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/history') {
    let ctx = {};
    const c = q.get('page_context'); if (c) { try { ctx = JSON.parse(c); } catch { return sendJson(res, 400, { ok: false, error: 'page_context must be JSON' }); } }
    try {
      const d = await tx.history({ dataVersion: q.get('data_version') || 0, pageContext: ctx });
      return sendJson(res, 200, { ok: true, data: d });
    } catch (e) {
      const msg = String(e && e.message || e);
      return sendJson(res, /ret=15006|未登录/.test(msg) ? 401 : 502, { ok: false, error: msg });
    }
  }

  if (p === '/api/following') {
    let pageParams = {}, ctx = {};
    const pp = q.get('page_params'); if (pp) { try { pageParams = JSON.parse(pp); } catch { return sendJson(res, 400, { ok: false, error: 'page_params must be JSON' }); } }
    const c = q.get('page_context'); if (c) { try { ctx = JSON.parse(c); } catch { return sendJson(res, 400, { ok: false, error: 'page_context must be JSON' }); } }
    try {
      const d = await tx.attentList({ pageParams, pageContext: ctx });
      return sendJson(res, 200, { ok: true, data: d });
    } catch (e) {
      const msg = String(e && e.message || e);
      return sendJson(res, /ret=15006|未登录/.test(msg) ? 401 : 502, { ok: false, error: msg });
    }
  }

  if (p === '/api/attent/status') {
    const keys = String(q.get('keys') || q.get('attent_key') || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!keys.length) return sendJson(res, 400, { ok: false, error: 'keys required (e.g. cid_mzc002000tqsinr)' });
    const d = await tx.attentStatus(keys);
    return sendJson(res, 200, { ok: true, data: d });
  }

  if (p === '/api/login/qrcode') return sendJson(res, 200, { ok: true, data: await tx.genQrCode() });

  if (p === '/api/login/qrcode/status') {
    const id = q.get('qr_code_id') || ''; if (!id) return sendJson(res, 400, { ok: false, error: 'qr_code_id required' });
    return sendJson(res, 200, { ok: true, data: await tx.qrCodeStatus(id) });
  }

  return sendJson(res, 404, { ok: false, error: 'not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);
    await handle(req, res, url);
  } catch (e) {
    console.error('[txv-api]', req.method, req.url, '->', e && e.message || e);
    try { sendJson(res, 502, { ok: false, error: String(e && e.message || e) }); } catch { /* ignore */ }
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 被占用，设置 PORT=8793 再启动` : e); process.exit(1); });
server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  腾讯视频 Web API 服务已启动');
  console.log('  网页版体验站：http://' + HOST + ':' + PORT + '/');
  console.log('  接口列表：    http://' + HOST + ':' + PORT + '/api');
  console.log('  登录态：' + (tx.isLoggedIn() ? '已加载本地 Cookie（可尝试 fhd）' : '无 Cookie（匿名：最高 shd 720P）'));
  console.log('');
});
