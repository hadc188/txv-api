#!/usr/bin/env node
// VIP 登录态播放验证：清晰度权限 → /api/play?defn=fhd → m3u8 无 KEY → 首段 TS 可拉
// 用法：先 `node server.mjs` 且已导入登录 Cookie（/api/me loggedIn:true），再 `node test/vip.mjs`
// 可选参数：--vid=<vid> --cid=<cid> --defn=fhd
const BASE = process.env.TXV_API_BASE || 'http://127.0.0.1:8792';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
const CID = args.cid || 'mzc002000tqsinr';
const VID = args.vid || 's41033wzafk';     // 喜人奇妙夜 第3季 第3期下（正片）
const DEFN = args.defn || 'fhd';

let pass = 0, fail = 0;
const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', name, info); };
async function api(path) {
  const r = await fetch(BASE + path); let j = null; try { j = await r.json(); } catch {}
  if (!j || !j.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
  return j.data;
}

const me = await api('/api/me');
console.log('== /api/me ==', JSON.stringify(me));
check('已登录（cookie 含 v_vusession）', me.loggedIn === true, 'vuid=' + me.vuid + ' nick=' + (me.nick || ''));
if (!me.loggedIn) { console.log('\n先导入登录 Cookie 再跑本脚本（见 README「登录态接口测试」）'); process.exitCode = 1; }

console.log('\n== /api/definition/auth?defn=' + DEFN + ' ==');
const auth = await api('/api/definition/auth?vid=' + encodeURIComponent(VID) + '&defn=' + encodeURIComponent(DEFN));
console.log('  pay_info_status=' + auth.pay_info_status + ' canPlay=' + auth.canPlay + ' player_toast=' + JSON.stringify(auth.raw.player_toast || '') + ' pay_toast=' + JSON.stringify(auth.raw.pay_toast || ''));
check('清晰度权限 pay_info_status=1（可播）', auth.pay_info_status === 1, 'defn=' + DEFN);

console.log('\n== /api/play?defn=' + DEFN + ' ==');
const d = await api('/api/play?cid=' + encodeURIComponent(CID) + '&vid=' + encodeURIComponent(VID) + '&defn=' + encodeURIComponent(DEFN));
console.log('  title:', d.title);
console.log('  qualities:', d.qualities.map(q => q.name + (q.selected ? '*' : '') + ' ' + q.width + '×' + q.height + ' bw=' + q.bandwidth).join(' | '));
console.log('  selected:', JSON.stringify(d.selectedQuality));
console.log('  durationSec:', d.durationSec, ' sizeMB:', Math.round((d.sizeBytes || 0) / 1048576), ' drm:', d.drm, ' enc:', d.enc, ' loginFlag:', d.loginFlag, ' loggedIn:', d.loggedIn);
check('播放地址已解析', !!d.hlsUrl && d.lines.length > 0, 'lines=' + d.lines.length);
check('选中清晰度 ' + DEFN, d.selectedQuality && d.selectedQuality.name === DEFN, 'selected=' + (d.selectedQuality && d.selectedQuality.name));
check('返回登录态播放（loggedIn）', d.loggedIn === true);

console.log('\n== m3u8 / TS ==');
const m3u8 = d.m3u8Inline || await (await fetch(d.hlsUrl, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/159', Referer: 'https://v.qq.com/' } })).text();
const segs = m3u8.split(/\r?\n/).filter(l => l && !l.startsWith('#'));
console.log('  m3u8 chars:', m3u8.length, ' segments:', segs.length, ' EXT-X-KEY:', m3u8.includes('#EXT-X-KEY'), ' EXT-X-MAP:', m3u8.includes('#EXT-X-MAP'));
check('m3u8 含分片', segs.length > 0);
check('m3u8 无 #EXT-X-KEY（明文 HLS）', !m3u8.includes('#EXT-X-KEY'));
const seg = new URL(segs[0], d.hlsUrl).href;
const sr = await fetch(seg, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/159', Referer: 'https://v.qq.com/' } });
const buf = Buffer.from(await sr.arrayBuffer());
console.log('  TS HTTP', sr.status, sr.headers.get('content-type'), 'bytes', buf.length, 'first 0x' + (buf[0] ?? 0).toString(16));
check('首段 TS 可下载且 0x47 同步', sr.ok && buf[0] === 0x47);

console.log(`\n${fail === 0 ? 'VIP PLAY OK' : 'VIP PLAY FAILED'}: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
