#!/usr/bin/env node
// 登录态接口测试：观看历史 / 关注列表 / 关注状态
// 用法：先启动服务 `node server.mjs`，再 `node test/account.mjs`
// 首次使用需在浏览器登录 v.qq.com 后把 document.cookie 导入（见 README「登录 Cookie」）
const BASE = process.env.TXV_API_BASE || 'http://127.0.0.1:8792';
async function get(path) {
  const r = await fetch(BASE + path);
  let j = null; try { j = await r.json(); } catch {}
  return { http: r.status, ok: !!(j && j.ok), data: j && j.data, error: j && j.error };
}
function show(name, r) {
  if (r.ok) { console.log('PASS', name, '=>', JSON.stringify(r.data).slice(0, 600)); return true; }
  console.log('FAIL', name, `HTTP ${r.http}`, '=>', r.error || 'unknown'); return false;
}

const me = await get('/api/me');
console.log('== /api/me ==', JSON.stringify(me.data));
if (!me.ok) { console.log('服务未运行？请先 cd txv-api && node server.mjs'); process.exit(1); }
if (!me.data.loggedIn) {
  console.log('\n[!] 当前 .data/cookie.txt 未包含 v_vusession —— 尚未登录。');
  console.log('    请按 README「登录 Cookie」一节导入你在浏览器登录 v.qq.com 后的 document.cookie，再重跑本脚本。');
}

let pass = 0, fail = 0;
const st = await get('/api/attent/status?keys=cid_mzc002000tqsinr');
show('关注状态（匿名可测）', st) ? pass++ : fail++;
console.log('    说明：value 0=HOLDER 1=ATTENTED 2=NO_ATTENT；匿名一般全是 NO_ATTENT');

const hist = await get('/api/history');
const hOk = show('观看历史 GetList', hist); hOk ? pass++ : fail++;
if (hOk) console.log('    提示：翻页把返回的 page_context / data_version 再传给 /api/history?page_context=...&data_version=...');

const fol = await get('/api/following');
const fOk = show('关注/订阅列表 GetAttentList', fol); fOk ? pass++ : fail++;
if (fOk) console.log('    提示：翻页把返回的 page_context / page_params 再传回 /api/following');

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
