#!/usr/bin/env node
// 端到端冒烟测试：频道 → 搜索 → 详情/选集 → 播放地址 → m3u8/TS；外加热搜/弹幕/清晰度权限。
// 用法：先 `node server.mjs`（在 txv-api 目录），再 `node test/smoke.mjs`
// 可用环境变量 TXV_API_BASE 覆盖（默认 http://127.0.0.1:8792）
const BASE = process.env.TXV_API_BASE || 'http://127.0.0.1:8792';
let pass = 0, fail = 0;
const check = (name, cond, info = '') => { if (cond) { pass++; console.log('PASS', name, info); } else { fail++; console.log('FAIL', name, info); } };
async function get(path) {
  const r = await fetch(BASE + path);
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok && !(j && j.ok === false)) throw new Error('HTTP ' + r.status + ' ' + path);
  return j || { ok: false };
}
const api = async (path) => { const j = await get(path); if (!j.ok) throw new Error(path + ' -> ' + JSON.stringify(j).slice(0, 300)); return j.data; };

console.log('== 0. me ==');
const me = await api('/api/me');
console.log('  loggedIn:', me.loggedIn, '| vuid:', me.vuid || '(none)', '| cookieLength:', me.cookieLength);

console.log('== 1. 频道 getPage ==');
const ch = await api('/api/channels?page_id=100101');
check('频道返回视频', ch.items.length > 0, `items=${ch.items.length} has_next=${ch.has_next_page}`);
const pick = ch.items.find((x) => x.cid) || ch.items[0];
console.log('  first:', pick.title, pick.cid, pick.vid);

console.log('== 2. 搜索 MbSearch ==');
const se = await api('/api/search?keyword=' + encodeURIComponent('三体'));
check('搜索三体', se.items.length > 0 && se.totalNum > 0, `totalNum=${se.totalNum} count=${se.count}`);
console.log('  first:', se.items[0].title, '| vid=', se.items[0].vid);

console.log('== 3. 热搜 HotRankHttp ==');
const hr = await api('/api/hotrank?page_size=10');
check('热搜榜', hr.tabs.some((t) => t.items.length > 0), 'tabs=' + hr.tabs.length + ' 热搜=' + (hr.tabs[0]?.items.length || 0));

console.log('== 4. 视频详情 / 剧集（喜人奇妙夜3） ==');
const d = await api('/api/video/detail?cid=mzc002000tqsinr&vid=y4103w7amhi');
check('详情标题', !!d.title, d.title);
check('剧集列表', d.episodes.length > 0, `episodes=${d.episodes.length} seasons=${d.seasons.length} sections=${d.sections.length}`);
console.log('  first epi:', d.episodes[0].title, d.episodes[0].vid, d.episodes[0].durationSec + 's');
const epiPick = d.episodes.find((e) => !e.full) || d.episodes[0];

console.log('== 5. 详情（单视频，无 cid 的搜索结果） ==');
const d1 = await api('/api/video/detail?vid=' + encodeURIComponent(se.items[0].vid));
check('单视频详情', d1.episodes.length > 0, d1.title + ' episodes=' + d1.episodes.length);

console.log('== 6. 播放地址 vinfo_proxy（登录 Cookie → fhd） ==');
const play = await api('/api/play?cid=mzc002000tqsinr&vid=' + encodeURIComponent(epiPick.vid) + '&defn=fhd');
check('返回播放线路', play.lines.length > 0 && !!play.hlsUrl, `selected=${play.selectedQuality?.name} (${play.selectedQuality?.cname}) lines=${play.lines.length}`);
console.log('  qualities:', play.qualities.map((q) => q.name + (q.selected ? '*' : '')).join(', '), '| durationSec=', play.durationSec, '| drm=', play.drm, '| enc=', play.enc, '| login=', play.loginFlag);
const m3u8 = play.m3u8Inline || await (await fetch(play.hlsUrl, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://v.qq.com/' } })).text();
check('m3u8 无 EXT-X-KEY', !m3u8.includes('#EXT-X-KEY'), `m3u8 len=${m3u8.length}`);
const segs = m3u8.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
check('m3u8 有分片', segs.length > 0, `segments=${segs.length}`);
const segurl = new URL(segs[0], play.hlsUrl).href;
const sr = await fetch(segurl, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://v.qq.com/' } });
const buf = Buffer.from(await sr.arrayBuffer());
check('TS 分片可下载且 0x47 同步', sr.ok && buf[0] === 0x47, `HTTP ${sr.status} ${sr.headers.get('content-type')} bytes=${buf.length} first=0x${buf[0]?.toString(16)}`);

console.log('== 7. 清晰度权限 getVideoDefinitionAuthInfo ==');
const auth = await api('/api/definition/auth?vid=' + encodeURIComponent(epiPick.vid) + '&defn=fhd');
console.log('  pay_info_status=', auth.pay_info_status, 'canPlay=', auth.canPlay);

console.log('== 8. 弹幕 ==');
const dm = await api('/api/danmaku?vid=s41033wzafk&max_segments=2');
check('弹幕分片', dm.segments.length > 0 && dm.segments.some((s) => (s.items || []).length > 0), `segmentCount=${dm.segmentCount} fetched=${dm.segments.length} items=${dm.segments.map((s) => (s.items || []).length).join('/')}`);

console.log('== 9. 登录二维码（需页面 Cookie） ==');
const qr = await api('/api/login/qrcode');
if (qr.data && qr.data.qr_code_id) {
  const st = await api('/api/login/qrcode/status?qr_code_id=' + encodeURIComponent(qr.data.qr_code_id));
  check('二维码生成+状态', !!st.data, `qr_code_id=${qr.data.qr_code_id.slice(0, 8)}… status=${st.data?.status}`);
} else {
  console.log('SKIP 未加载页面 Cookie（' + (qr.note || 'empty') + '）');
}

console.log(`\n${fail === 0 ? 'ALL PASS' : 'SOME FAILED'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
