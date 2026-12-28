// 腾讯视频（v.qq.com 网页端）接口客户端 —— 全部为 2026-12-28 实测可用的接口。
// 只依赖 Node 内置 fetch / crypto / fs。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decryptProxyhttp } from './vinfo.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '.data');
const COOKIE_FILE = path.join(DATA_DIR, 'cookie.txt');
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0';

// ---------------------------------------------------------------------------
// cookie 管理（仅本机 .data/cookie.txt；不写入任何日志/文档）
// ---------------------------------------------------------------------------
let cookie = '';
function isPlausibleCookie(v) {
  const s = String(v || '').trim();
  if (!s || /[\r\n]/.test(s)) return false;
  if (s.startsWith('$') || s.startsWith('{') || s.startsWith('[')) return false;
  // 至少要有若干个 name=value; name=value 的 Cookie 对
  return /^[^=;\s]+=[^;]*(?:;\s*[^=;\s]+=[^;]*)+$/.test(s) || /^[^=;\s]+=[^;]+$/.test(s);
}
function loadCookieFromDisk() {
  if (cookie) return cookie;
  try { const raw = fs.readFileSync(COOKIE_FILE, 'utf8').trim(); cookie = isPlausibleCookie(raw) ? raw : ''; } catch { cookie = ''; }
  return cookie;
}
loadCookieFromDisk();
if (process.env.TXV_COOKIE) cookie = process.env.TXV_COOKIE.trim();
if (process.env.TXV_ANON === '1') cookie = '';   // 强制匿名模式（测试用）

const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');
function safeDecode(v) {
  try { return decodeURIComponent(v); } catch { return v || ''; }
}
function readProfile() {
  try { return JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8')); } catch { return null; }
}
function writeProfile(p) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (p) fs.writeFileSync(PROFILE_FILE, JSON.stringify(p), { encoding: 'utf8', mode: 0o600 });
    else fs.rmSync(PROFILE_FILE, { force: true });
  } catch { /* ignore */ }
}
function parseCookieMap(str) {
  const map = new Map();
  for (const part of String(str || '').split(/;\s*/)) {
    if (!part) continue;
    const i = part.indexOf('=');
    if (i <= 0) continue;
    map.set(part.slice(0, i).trim(), part.slice(i + 1));
  }
  return map;
}
function mapToCookie(map) {
  return Array.from(map.entries()).filter(([k]) => k).map(([k, v]) => `${k}=${v}`).join('; ');
}

export function setCookie(c) {
  const v = String(c || '').trim().replace(/^["']|["']$/g, '');
  if (!isPlausibleCookie(v)) {
    throw new Error('cookie 格式无效：应是在 v.qq.com 页面执行 copy(document.cookie) 得到的 name=value; name=value 字符串（当前内容看起来像命令文本 / 剪贴板不是 Cookie）');
  }
  cookie = v;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(COOKIE_FILE, cookie, { encoding: 'utf8', mode: 0o600 });
  if (!isLoggedIn()) writeProfile(null);
  return { loggedIn: isLoggedIn(), cookieLength: cookie.length };
}
export function cookieGet(name) {
  const m = new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)').exec(cookie || '');
  return m ? m[1] : '';
}
export function isLoggedIn() { return !!(cookieGet('v_vusession') || cookieGet('vqq_vusession')); }
export function me() {
  const prof = readProfile() || {};
  const nick = prof.nick || safeDecode(cookieGet('qq_nick') || cookieGet('wx_nick') || '');
  const avatar = prof.head || safeDecode(cookieGet('qq_head') || cookieGet('wx_head') || '');
  return {
    loggedIn: isLoggedIn(),
    cookieLength: (cookie || '').length,
    vuid: cookieGet('v_vuserid') || cookieGet('vqq_vuserid') || '',
    mainLogin: cookieGet('main_login') || '',
    hasVideoGuid: !!cookieGet('video_guid'),
    nick: isLoggedIn() ? nick : '',
    avatar: isLoggedIn() && /^https?:\/\//.test(avatar) ? avatar : '',
  };
}

// 登出：仅清除账号会话键，保留 video_guid / _qimei_* 等页面设备上下文以便继续生成二维码
export function logout() {
  const KEEP = new Set([
    'video_guid', 'qq_domain_video_guid_verify', 'video_platform', 'vsite_ssr_cookie', 'QQLivePCVer',
    '_qimei_uuid42', '_qimei_i_1', '_qimei_i_2', '_qimei_i_3', '_qimei_q32', '_qimei_q36', '_qimei_h38', '_qimei_fingerprint',
    'pgv_pvid', 'pgv_info', 'ts_uid', 'ts_refer', 'ts_last', 'bucket_id',
  ]);
  const map = parseCookieMap(cookie);
  for (const k of Array.from(map.keys())) {
    if (!KEEP.has(k) && !k.startsWith('_qimei_')) map.delete(k);
  }
  cookie = mapToCookie(map);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(COOKIE_FILE, cookie, { encoding: 'utf8', mode: 0o600 });
  writeProfile(null);
  return { loggedIn: isLoggedIn(), cookieLength: cookie.length, keptDeviceCookie: !!cookieGet('video_guid') };
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------
export function randomHex(bytes = 16) { return crypto.randomBytes(bytes).toString('hex'); }
export function stripTags(s) {
  return String(s ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
function normalizePic(u) { u = String(u || ''); return u.startsWith('http://') ? 'https://' + u.slice(7) : u; }
function safeJson(s, d = null) { try { return JSON.parse(s); } catch { return d; } }

function baseHeaders(json = false, withCookie = true) {
  const h = { 'User-Agent': UA, 'Origin': 'https://v.qq.com', 'Referer': 'https://v.qq.com/' };
  if (withCookie && cookie) h.Cookie = cookie;
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

async function httpText(url, { method = 'GET', headers = {}, body, timeout = 30000 } = {}) {
  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 120)}: ${text.slice(0, 200)}`);
  return text;
}
async function postJson(url, body, { headers = {}, timeout = 30000, withCookie = true } = {}) {
  const text = await httpText(url, { method: 'POST', headers: { ...baseHeaders(true, withCookie), ...headers }, body: JSON.stringify(body), timeout });
  try { return JSON.parse(text); } catch { throw new Error('invalid JSON: ' + text.slice(0, 200)); }
}
async function getJson(url, { headers = {}, timeout = 20000, withCookie = true } = {}) {
  const text = await httpText(url, { headers: { ...baseHeaders(false, withCookie), ...headers }, timeout });
  try { return JSON.parse(text); } catch { throw new Error('invalid JSON: ' + text.slice(0, 200)); }
}

// ---------------------------------------------------------------------------
// 1. 频道页 getPage（匿名可用）
// ---------------------------------------------------------------------------
export const CHANNELS = [
  ['100101', '首页'], ['100113', '电视剧'], ['100173', '电影'], ['100109', '综艺'], ['100119', '动漫'],
  ['100150', '少儿'], ['100105', '纪录片'], ['100103', '体育'], ['100114', '生活'], ['100118', '音乐'], ['110507', '游戏'],
];

export async function channel({ pageId = '100101', pageContext = null, appid = '3000010' } = {}) {
  const client = appid === '3000005';
  const url = `https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage?video_appid=${appid}` + (client ? '&vversion_platform=16' : '');
  const pid = String(pageId || '100101');
  const body = {
    page_context: pageContext && typeof pageContext === 'object' ? pageContext : null,
    page_params: { page_id: pid, page_type: 'channel' },
    page_bypass_params: {
      params: { caller_id: appid, data_mode: 'default', page_id: pid, page_type: 'channel', platform_id: client ? '16' : '2', user_mode: 'default' },
      scene: 'channel', abtest_bypass_id: randomHex(16),
    },
  };
  if (client) body.page_bypass_params.app_version = '11.196.5391.0';
  const j = await postJson(url, body);
  if (j.ret !== 0) throw new Error(`getPage ret=${j.ret} ${j.msg || ''}`);
  const d = j.data || {};
  const cards = d.CardList || [];
  const types = {};
  for (const c of cards) types[c.type || '?'] = (types[c.type || '?'] || 0) + 1;
  return {
    page_id: pid, appid,
    has_next_page: !!d.has_next_page,
    page_context: d.page_context || null,
    card_types: types,
    items: collectPageVideos(cards),
    raw: cards,
  };
}

function collectPageVideos(cards) {
  const out = [], seen = new Set();
  const visit = (c) => {
    if (Array.isArray(c)) { c.forEach(visit); return; }
    if (!c || typeof c !== 'object') return;
    const p = c.params || {};
    const vid = p.vid || p.cut_vid || '';
    const title = p.title || p.vid_title || p.video_titleX || '';
    if (vid && title && !seen.has(vid)) {
      seen.add(vid);
      out.push({
        cid: p.cid || '', vid, title: stripTags(title),
        subtitle: p.second_title || p.rec_subtitle || p.vid_type_name || '',
        pic: normalizePic(p.vid_image_url || p.image_url || p.cut_image_url || p.vid_pic_latest_hz || p.cut_pic_latest_hz || p.new_pic_hz || ''),
        kind: p.vid_type_name || p.video_type || '',
      });
    }
    for (const v of Object.values(c.children_list || {})) if (v && Array.isArray(v.cards)) visit(v.cards);
  };
  (cards || []).forEach(visit);
  return out;
}

// ---------------------------------------------------------------------------
// 2. 搜索 MbSearch（匿名可用；需 Origin/Referer https://v.qq.com）
// ---------------------------------------------------------------------------
export async function search(keyword) {
  const q = String(keyword || '').trim();
  if (!q) throw new Error('keyword required');
  const url = 'https://pbaccess.video.qq.com/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vversion_platform=16';
  const j = await postJson(url, { query: q });
  if (j.ret !== 0) throw new Error(`MbSearch ret=${j.ret} ${j.msg || ''}`);
  const d = j.data || {};
  const nl = d.normalList || {};
  const items = [];
  for (const it of nl.itemList || []) {
    const vi = it.videoInfo; if (!vi) continue;
    const vd = vi.videoDoc || {};
    let vid = vd.vid || '';
    if (!vid) { const m = /[?&]vid=([^&]+)/.exec(vd.dataKey || vi.dataKey || ''); if (m) vid = m[1]; }
    if (!vid) continue;
    items.push({
      vid, cid: vd.cid || '', title: stripTags(vi.title || ''),
      subtitle: [vi.typeName, vi.views].filter(Boolean).join(' · '),
      pic: normalizePic(vi.imgUrl || ''), kind: vi.typeName || '',
      durationSec: Number(vd.timeLong) || 0, uploader: vd.uploader || '',
    });
  }
  return { keyword: q, totalNum: nl.totalNum ?? null, count: items.length, items };
}

// ---------------------------------------------------------------------------
// 3. 热搜 HotRankHttp（匿名可用）
// ---------------------------------------------------------------------------
export async function hotrank({ pageNum = 0, pageSize = 10 } = {}) {
  const url = 'https://pbaccess.video.qq.com/trpc.videosearch.hot_rank.HotRankServantHttp/HotRankHttp';
  const j = await postJson(url, { page_num: Number(pageNum) || 0, page_size: Number(pageSize) || 10 });
  if (j.ret !== 0) throw new Error(`HotRankHttp ret=${j.ret} ${j.msg || ''}`);
  const tabs = ((j.data || {}).navItemList || []).map((nav) => {
    const hr = nav.hotRankResult || {};
    return { name: nav.tabName || '', id: nav.tabId || '', totalSize: hr.totalSize ?? null, items: (hr.rankItemList || []).map((x) => ({ title: x.title || '' })) };
  });
  return { tabs };
}

// ---------------------------------------------------------------------------
// 4. 视频详情（主页面数据 + 剧集列表）——匿名可用
//    GET https://v.qq.com/x/cover/{cid}/{vid}.html 取 xs；POST PageService/getPage（desk_detail）
// ---------------------------------------------------------------------------
export async function getStartupConfig(cid, vid) {
  const urls = [];
  if (cid) urls.push(`https://v.qq.com/x/cover/${cid}/${vid}.html`);
  urls.push(`https://v.qq.com/x/page/${vid}.html`);
  let lastErr = null;
  for (const pageUrl of urls) {
    try {
      const html = await httpText(pageUrl, { headers: { 'User-Agent': UA, ...(cookie ? { Cookie: cookie } : {}), Referer: 'https://v.qq.com/' }, timeout: 25000 });
      const xsM = /"vinfoConfig"\s*:\s*\{[^{}]*"xs"\s*:\s*"([^"]+)"/.exec(html);
      const dm = /"vinfoProxyDomain"\s*:\s*"([^"]+)"/.exec(html);
      if (!xsM) { lastErr = new Error('xs not found in ' + pageUrl); continue; }
      return { xs: xsM[1], domain: dm ? dm[1] : 'vd6.l.qq.com', pageUrl };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('cannot fetch detail page config');
}

export async function detail({ cid = '', vid = '' } = {}) {
  vid = String(vid || '').trim(); cid = String(cid || '').trim();
  if (!vid) throw new Error('vid required');
  const { xs, domain, pageUrl } = await getStartupConfig(cid, vid);
  const guid = randomHex(16);
  const url = `https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage?video_appid=3000010&vversion_platform=2&vversion_name=8.5.96&vdevice_guid=${guid}`;
  const e = { cid, history_vid: '', vid, new_mark_label_enabled: '1', is_pc_new_detail_page: '0', is_from_web_flyflow: '1', lid: '' };
  const body = {
    page_params: { ad_wechat_authorization_status: '0', req_from: 'web_vsite', ad_exp_ids: '', pc_sdk_version: '', pc_oaid: '', new_mark_label_enabled: '1', pc_device_info: '', support_pc_yyb_mobile_app_engine: '0', pc_wegame_version: '', ...e },
    page_bypass_params: { params: { caller_id: '3000010', platform_id: '2' }, scene: 'desk_detail', app_version: '', abtest_bypass_id: guid },
    page_context: {},
  };
  const j = await postJson(url, body, { timeout: 35000 });
  if (j.ret !== 0) throw new Error(`detail ret=${j.ret} ${j.msg || ''}`);
  return parseDetail(j.data || {}, { cid, vid, xs, domain, pageUrl });
}

export function parseDetail(data, { cid = '', vid = '', xs = '', domain = '', pageUrl = '' } = {}) {
  const cards = data.CardList || [];
  const find = (t) => cards.find((c) => c.type === t);
  const intro = find('pc_introduction');
  const ip = intro?.children_list?.['0']?.cards?.[0]?.params || {};
  const score = safeJson(ip.score_info, {}) || {};
  const stars = safeJson(ip.star_list, []) || [];
  const matrix = safeJson(ip.matrix_infos, {}) || {};
  const epCard = find('pc_web_episode_list');
  const episodes = [], seasons = [], sections = [];
  for (const v of Object.values(epCard?.children_list || {})) {
    for (const c of v.cards || []) {
      const p = c.params || {}; const t = p['card_render@item_type'];
      if (t === '1' && (p.vid || c.id)) {
        episodes.push({
          index: Number(p['card_render@item_idx']) || 0, cid: p.cid || cid, vid: p.vid || c.id,
          title: stripTags(p.c_title_output || p.title || ''), durationSec: Number(p.duration) || 0,
          pic: normalizePic(p.image_url || p.c_pic_hz || ''), full: p.c_full === '1',
        });
      } else if (t === '28') {
        seasons.push({ title: stripTags(p.title || ''), selected: p.selected === '1', pageContext: p.page_context || '' });
      } else if (t === '60') {
        sections.push({ title: stripTags(p.title || ''), selected: p.selected === '1', pageContext: p.page_context || '' });
      }
    }
  }
  episodes.sort((a, b) => a.index - b.index);
  const modules = cards.map((c) => ({ type: c.type || '', title: stripTags(c.params?.mod_title || c.params?.ZT_leaf_head || '') }));
  return {
    cid, vid,
    title: stripTags(ip.title || intro?.params?.mod_title || ''),
    subtitle: ip.sub_title && ip.sub_title !== '简介' ? stripTags(ip.sub_title) : '',
    description: stripTags(ip.cover_description || ip.column_description || ip.video_description || ''),
    cover: normalizePic(ip.new_pic_hz || ip.new_pic_vt || ''),
    coverVertical: normalizePic(ip.new_pic_vt || ''),
    year: String(ip.cover_year || ip.year || ''), area: String(ip.area_name || ''),
    genres: String(ip.main_genres || ip.type || ''), tags: safeJson(ip.tag_list, null) || safeJson(ip.poi_infos, []),
    score: { video: score.video_score || '', douban: score.douban_score || '' },
    actors: stars.map((s) => s.name).filter(Boolean),
    episodeAll: String(ip.episode_all || ''),
    detailInfo: stripTags(ip.detail_info || ''), hot: String(ip.hot_num || ''),
    updateInfo: matrix.updated_info || null,
    episodes, seasons, sections, modules,
    _page: { pageUrl, domain, xs },
  };
}

// ---------------------------------------------------------------------------
// 5. 播放地址解析：vinfo_proxy → 解密 vinfo → HLS(m3u8)
//    匿名可用（最高 shd）；带登录 cookie 可取 fhd
// ---------------------------------------------------------------------------
export async function play({ cid = '', vid = '', defn = '' } = {}) {
  vid = String(vid || '').trim(); cid = String(cid || '').trim();
  if (!vid) throw new Error('vid required');
  const { xs, domain, pageUrl } = await getStartupConfig(cid, vid);
  const guid = cookieGet('video_guid') || randomHex(16);
  const vuid = cookieGet('v_vuserid') || cookieGet('vqq_vuserid') || cookieGet('vuserid') || '';
  const vinfoParams = { playerVersion: '1.80.0', adVersion: '4.4.8', href: pageUrl, vinfoProtoVer: '9', adProtoVer: '2026091701', dynamicConfig: {} };
  if (defn) vinfoParams.defn = String(defn);
  const body = { cid, vid, vqqcookie: cookie || ('video_guid=' + guid), playParams: {}, vinfoParams };
  const res = await fetch(`https://${domain}/vinfo_proxy`, {
    method: 'POST', headers: { 'User-Agent': UA, 'Origin': 'https://v.qq.com', 'Referer': 'https://v.qq.com/', 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch { throw new Error(`vinfo_proxy bad json HTTP ${res.status}: ${text.slice(0, 200)}`); }
  if (j.ret !== 0 || !j.data) throw new Error(`vinfo_proxy ret=${j.ret} msg=${j.message || ''}`);
  const d = j.data; const ph = d.proxyhttp || {};
  if (Number(ph.errCode) !== 0) throw new Error('vinfo_proxy errCode=' + ph.errCode);
  const vi = decryptProxyhttp(ph, { xs, vuid, guid, cid, vid, flowid: d.flowid || '' });
  return parseVinfo(vi, d, { cid, vid, loggedIn: isLoggedIn() });
}

export function parseVinfo(vi, d = {}, { cid = '', vid = '', loggedIn = false } = {}) {
  const fl = vi.fl?.fi || [];
  const v0 = vi.vl?.vi?.[0] || {};
  const ul = v0.ul || {}; const ui = ul.ui || [];
  const inline = ul.m3u8 || '';
  const lines = ui.map((x) => {
    let hlsUrl = '';
    if (inline) hlsUrl = x.url;
    else if (x.hls?.pt) { try { hlsUrl = new URL(x.hls.pt, x.url).href; } catch { hlsUrl = ''; } }
    if (!hlsUrl && /\.m3u8(\?|$)/.test(x.url || '')) hlsUrl = x.url;
    return { url: x.url, hlsUrl, vt: x.vt, hls: x.hls || null };
  });
  const sel = fl.find((x) => x.sl === 1) || fl[0] || null;
  const vid0 = v0.vid || vid;
  return {
    cid: v0.cid || cid, vid: vid0,
    title: stripTags((d.videoInfo && (d.videoInfo.c_title_output || d.videoInfo.c_title_detail || d.videoInfo.title)) || ''),
    cover: normalizePic(d.coverInfo?.new_pic_hz || d.coverInfo?.new_pic_vt || ''),
    selectedQuality: sel ? { id: sel.id, name: sel.name, cname: sel.cname, resolution: sel.resolution, bandwidth: sel.bandwidth, width: sel.width, height: sel.height } : null,
    qualities: fl.map((x) => ({ id: x.id, name: x.name, cname: x.cname, resolution: x.resolution, width: x.width, height: x.height, bandwidth: x.bandwidth, vfps: x.vfps, drm: x.drm, selected: x.sl === 1 })),
    hlsUrl: lines[0]?.hlsUrl || '',
    lines,
    m3u8Inline: inline || undefined,
    durationSec: v0.td != null ? Number(v0.td) : null,
    sizeBytes: v0.fs != null ? Number(v0.fs) : null,
    drm: v0.drm, enc: v0.enc, loginFlag: vi.login,
    loggedIn, flowid: d.flowid || '',
  };
}

// ---------------------------------------------------------------------------
// 6. 清晰度权限 getVideoDefinitionAuthInfo（匿名→2；登录且可播→1）
// ---------------------------------------------------------------------------
export async function definitionAuth({ vid = '', defn = 'fhd' } = {}) {
  if (!vid) throw new Error('vid required');
  const url = 'https://vip.video.qq.com/rpc/com.tencent.qqlive.protocol.pb.DefinitionService/getVideoDefinitionAuthInfo';
  const j = await postJson(url, { action_type: '0', video_info: { vid: String(vid), definitionKey: String(defn) }, platform: '16' });
  return { vid: String(vid), definitionKey: String(defn), pay_info_status: j.pay_info_status, canPlay: j.pay_info_status === 1, raw: j };
}

// ---------------------------------------------------------------------------
// 7. 弹幕（dm.video.qq.com，匿名可用）
// ---------------------------------------------------------------------------
export async function danmaku({ vid = '', maxSegments = 2 } = {}) {
  if (!vid) throw new Error('vid required');
  const base = await getJson(`https://dm.video.qq.com/barrage/base/${encodeURIComponent(vid)}`);
  const idx = base.segment_index || {};
  const list = Object.values(idx).sort((a, b) => Number(a.segment_start) - Number(b.segment_start)).slice(0, Math.max(1, Number(maxSegments) || 2));
  const segments = [];
  for (const s of list) {
    try {
      const seg = await getJson(`https://dm.video.qq.com/barrage/segment/${encodeURIComponent(vid)}/${s.segment_name}`);
      segments.push({ name: s.segment_name, start: Number(s.segment_start) || 0, items: seg.barrage_list || [] });
    } catch (e) { segments.push({ name: s.segment_name, error: String(e.message || e) }); }
  }
  return { vid, total: Number(base.total) || 0, segmentCount: Object.keys(idx).length, segmentSpan: Number(base.segment_span) || 0, segments };
}

// ---------------------------------------------------------------------------
// 8. 登录（二维码）：需要浏览器 cookie（qimei/guid）；见 README
// ---------------------------------------------------------------------------
export async function genQrCode() {
  const url = 'https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/GenQRCode?video_appid=3000005&vversion_platform=16';
  const call = () => postJson(url, { qrcode_id_type: 1, last_qr_code_id: '' }, { timeout: 15000 });
  let j = await call();
  if (!j.data) {
    // 兜底：全新环境没有页面上下文 Cookie 时，先拉一次 v.qq.com 首页获取 set-cookie 再重试
    try {
      const r = await fetch('https://v.qq.com/', { headers: { 'User-Agent': UA } });
      const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
      const map = parseCookieMap(cookie);
      map.set('video_guid', cookieGet('video_guid') || randomHex(16));
      for (const line of sc) {
        const pair = line.split(';')[0];
        const i = pair.indexOf('=');
        if (i > 0) map.set(pair.slice(0, i).trim(), pair.slice(i + 1));
      }
      setCookie(mapToCookie(map));
      j = await call();
    } catch { /* keep original */ }
  }
  return { ret: j.ret, msg: j.msg || '', data: j.data || null, note: j.data ? undefined : '未返回二维码：页面 Cookie 上下文不足，可在「Cookie 导入」里粘贴浏览器 Cookie 后重试' };
}
export async function qrCodeStatus(qrCodeId) {
  if (!qrCodeId) throw new Error('qr_code_id required');
  const url = 'https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/QRCodeStatus?video_appid=3000005&vversion_platform=16';
  const j = await postJson(url, { qr_code_id: qrCodeId }, { timeout: 15000 });
  return { ret: j.ret, msg: j.msg || '', data: j.data || null };
}

// 扫码确认（status=3）后调用官方 WebAccount/Login 换取 vusession 并合并本地 Cookie
export async function qrCodeLoginById(qrCodeId) {
  if (!qrCodeId) throw new Error('qr_code_id required');
  const url = 'https://pbaccess.video.qq.com/trpc.anywhere_door.account.WebAccount/Login?video_appid=3000005';
  const guid = cookieGet('video_guid') || randomHex(16);
  const body = {
    main_login: '',
    device_info: { platform: '16', guid, appid: '3000005', version: '8.5.96', dev_brand: '', dev_model: '' },
    login_request: {
      login_type: 4,
      sign_info: { sign: '', original_data: '', h38: cookieGet('_qimei_h38') || '', qimei36: cookieGet('_qimei_q36') || '' },
      qr_code_login_request: { qr_code_id: qrCodeId, qq_app_id: '101716155', wx_app_id: 'wx48a35671e49b6b57' },
    },
  };
  const text = await httpText(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://v.qq.com', Referer: 'https://v.qq.com/client/win/login.html', Cookie: cookie || `video_guid=${guid}` },
    body: JSON.stringify(body),
    timeout: 15000,
  });
  const j = JSON.parse(text);
  if (j.ret !== 0 || !j.data) return { success: false, errorCode: j.ret ?? -1, message: j.msg || '登录接口返回异常' };
  if (j.data.error_code !== 0 || !j.data.login_response) {
    return { success: false, errorCode: j.data.error_code ?? -1, message: String(j.data.error_msg || '扫码登录失败，请重试') };
  }
  const lr = j.data.login_response;
  const vusession = String(lr.vusession || '');
  const vuid = String(lr.vuid || lr.user_info?.vuid || '');
  if (!vusession) return { success: false, errorCode: -1, message: '登录回包未包含 vusession' };

  const thirdType = Number(lr.third_info?.third_type || 0);
  const mainLogin = thirdType === 2 ? 'wx' : 'qq';
  const map = parseCookieMap(cookie);
  map.set('main_login', mainLogin);
  map.set('v_vuserid', vuid);
  map.set('v_vusession', vusession);
  if (lr.vurefresh) map.set('v_vurefresh', String(lr.vurefresh));
  if (mainLogin === 'wx') {
    map.delete('vqq_vusession'); map.delete('vqq_vuserid');
    if (lr.third_info?.access_token) map.set('v_t_access_token', String(lr.third_info.access_token));
    if (lr.third_info?.open_id) map.set('v_t_openid', String(lr.third_info.open_id));
  } else {
    map.set('vqq_vuserid', vuid);
    map.set('vqq_vusession', vusession);
    if (lr.third_info?.app_id) map.set('vqq_appid', String(lr.third_info.app_id));
    if (lr.third_info?.open_id) map.set('vqq_openid', String(lr.third_info.open_id));
    if (lr.third_info?.access_token) map.set('vqq_access_token', String(lr.third_info.access_token));
  }
  setCookie(mapToCookie(map));
  const prof = {
    nick: lr.user_info?.user_nick || '',
    head: lr.user_info?.user_head || '',
    mainLogin,
    vuid,
    updatedAt: Date.now(),
  };
  writeProfile(prof);
  return { success: true, loggedIn: isLoggedIn(), vuid, nick: prof.nick, head: prof.head, mainLogin, cookieLength: cookie.length };
}

// ---------------------------------------------------------------------------
// 9. 观看历史（需要登录 Cookie）：trpc.video_history.interface_server.InterfaceService
//    请求格式取自 v.qq.com 网页播放器内置代码（PbHistoryRequestApi）
// ---------------------------------------------------------------------------
const HISTORY_API = 'https://pbaccess.video.qq.com/trpc.video_history.interface_server.InterfaceService';
const HISTORY_QS = 'video_appid=3000010&vversion_platform=2&vversion_name=8.2.95';
// 脱敏：网页端 history 请求头里的 appkey 不写进仓库；运行时从环境变量 TXV_HISTORY_APPKEY 读取。
// 需要 /api/history 时请自行从 v.qq.com 的登录/播放器 bundle 中找到该公开 web appkey 并设置环境变量。
const HISTORY_TRANS = JSON.stringify({ history_head: `appid=web_attent&appkey=${process.env.TXV_HISTORY_APPKEY || '<HISTORY_WEB_APPKEY>'}` });
const NEED_LOGIN_HINT = '（需要有效的 v.qq.com 登录 Cookie；若已设置请检查是否过期 / 是否包含 v_vusession、v_vuserid、video_guid）';

/** 观看历史列表：POST /GetList。成功时原样返回上游 {ret,msg,data}；未登录抛错（ret 15006）。 */
export async function history({ dataVersion = 0, pageContext = {}, noPoster = true } = {}) {
  if (!isLoggedIn()) throw new Error('未登录：本地没有 v_vusession（请先 POST /api/cookie 导入登录后的 document.cookie）');
  const url = `${HISTORY_API}/GetList?${HISTORY_QS}`;
  const body = { data_version: Number(dataVersion) || 0, page_context: pageContext && typeof pageContext === 'object' ? pageContext : {}, no_poster: !!noPoster, union_req: [] };
  const j = await postJson(url, body, { headers: { 'Trpc-Trans-Info': HISTORY_TRANS }, timeout: 25000 });
  if (j.ret !== 0) throw new Error(`GetList ret=${j.ret} ${j.msg || ''}` + (j.ret === 15006 ? NEED_LOGIN_HINT : ''));
  return j;
}

/** 历史数据版本：POST /GetDataVersionV2 */
export async function historyVersion() {
  if (!isLoggedIn()) throw new Error('未登录：本地没有 v_vusession' + NEED_LOGIN_HINT);
  const url = `${HISTORY_API}/GetDataVersionV2?${HISTORY_QS}`;
  const j = await postJson(url, undefined, { headers: { 'Trpc-Trans-Info': HISTORY_TRANS }, timeout: 20000 });
  if (j.ret !== 0) throw new Error(`GetDataVersionV2 ret=${j.ret} ${j.msg || ''}` + (j.ret === 15006 ? NEED_LOGIN_HINT : ''));
  return j;
}

// ---------------------------------------------------------------------------
// 10. 关注（追剧/订阅）列表：trpc.universal_backend_service.video_attent.AttentService
//     GetAttentList 需登录；GetAttentStatus 匿名可用（实测）
// ---------------------------------------------------------------------------
const ATTENT_API = 'https://pbaccess.video.qq.com/trpc.universal_backend_service.video_attent.AttentService';
export const ATTENT_STATUS = { 0: 'HOLDER', 1: 'ATTENTED', 2: 'NO_ATTENT' };

/** 关注列表：POST /GetAttentList（video_appid=3000005&vversion_platform=16）。未登录返回 ret 15006。 */
export async function attentList({ pageParams = {}, pageContext = {} } = {}) {
  const url = `${ATTENT_API}/GetAttentList?video_appid=3000005&vversion_platform=16`;
  const body = { page_params: pageParams && typeof pageParams === 'object' ? pageParams : {}, page_context: pageContext && typeof pageContext === 'object' ? pageContext : {} };
  const j = await postJson(url, body, { timeout: 25000 });
  if (j.ret !== 0) throw new Error(`GetAttentList ret=${j.ret} ${j.msg || ''}` + (j.ret === 15006 ? NEED_LOGIN_HINT : ''));
  return j;
}

/** 关注状态：POST /GetAttentStatus，body {attent_key:["cid_xxx"/"vid_xxx"]}。匿名也可用。 */
export async function attentStatus(keys = []) {
  const ks = (Array.isArray(keys) ? keys : [keys]).map(String).filter(Boolean);
  if (!ks.length) throw new Error('keys required (e.g. cid_mzc002000tqsinr)');
  const url = `${ATTENT_API}/GetAttentStatus?video_appid=3000010&vversion_platform=16`;
  const j = await postJson(url, { attent_key: ks }, { timeout: 20000 });
  if (j.ret !== 0) throw new Error(`GetAttentStatus ret=${j.ret} ${j.msg || ''}`);
  const d = j.data || {};
  const status = {};
  for (const [k, v] of Object.entries(d.status_map || {})) status[k] = { value: v, label: ATTENT_STATUS[v] || String(v) };
  return { status, count_map: d.count_map || {}, loggedIn: isLoggedIn() };
}

// 其它已测：getPage 的页面 id 列表
export const PAGE_IDS = { home: '100101', tv: '100113', movie: '100173', variety: '100109', anime: '100119', child: '100150', doc: '100105', sports: '100103' };
