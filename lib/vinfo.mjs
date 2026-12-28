// vinfo enc=1 解密（Node 移植自 video-detail-vue 的 wQ → EQ → bQ；算法与 api_research/vinfo_decrypt.py 等价）。
// 输入：cipher = data.proxyhttp.vinfo（enc=1 字符串）
//      key    = (vuid || 'guest') + video_guid + cid + vid + flowid
//      xs     = 详情页 HTML 里 window.__STARTUP_CONFIG__.vinfoConfig.xs
// 输出：标准 vinfo JSON 字符串

const O1 = 2166136261, cQ = 16777619, dQ = 2654435761;
const fQ = 608135816, pQ = 2242054355, hQ = 320440878, _Q = 57701188;
const DE = 64, PE = 8192;

const Ux = new Uint8Array(95);
for (let e = 0; e < 95; e += 1) Ux[e] = e;

function mQ(e) {
  let t = O1;
  for (let r = 0; r < e.length; r += 1) { t ^= e.charCodeAt(r); t = Math.imul(t, cQ); }
  return t >>> 0 || O1;
}
function su(e) {
  let t = e >>> 0;
  t ^= t >>> 16; t = Math.imul(t, 2146121005);
  t ^= t >>> 15; t = Math.imul(t, 2221713035);
  t ^= t >>> 16; return t >>> 0 || O1;
}
function L_(e, t = 0, r = e.length) {
  let n = '';
  for (let i = t; i < r; i += PE) n += String.fromCharCode(...e.subarray(i, Math.min(i + PE, r)));
  return n;
}
function vQ(e, r, n) {
  r.set(Ux);
  let s = su(e ^ fQ), a = su(e ^ pQ), u = su(e ^ hQ), l = su(e ^ _Q);
  for (let c = 94; c > 0; c -= 1) {
    s >>>= 0; a >>>= 0; u >>>= 0; l >>>= 0;
    const d = (s + a | 0) + l | 0;
    l = l + 1 | 0;
    s = a ^ a >>> 9;
    a = u + (u << 3) | 0;
    u = (u << 21 | u >>> 11) >>> 0;
    u = u + d | 0;
    const f = (d >>> 0) % (c + 1), p = r[c];
    r[c] = r[f]; r[f] = p;
  }
  for (let c = 0; c < 95; c += 1) { const d = 32 + c, f = 32 + r[c]; n[f] = d; }
}
export function decryptVinfo(e, t, r) {
  const i = e.length, o = new Uint8Array(i), s = [], a = [];
  const u = mQ(t + ':salt:' + r);
  const l = new Uint8Array(95), cc = new Uint8Array(127);
  let d = su(u ^ 2779096485) & 255;
  for (let h = 0; h < i; h += DE) {
    const m = h >>> 6, b = su(u ^ Math.imul(m + 1, dQ) ^ d);
    vQ(b, l, cc);
    const v = Math.min(h + DE, i);
    let g = d;
    for (let k = h; k < v; k += 1) {
      const E = e.charCodeAt(k);
      if (E > 255) { o[k] = 0; s.push(k); a.push(e[k]); g = g + (E & 255) & 255; continue; }
      let w = E;
      if (E >= 32 && E <= 126) w = cc[E];
      o[k] = w; g = g + w & 255;
    }
    d = g;
  }
  if (s.length === 0) return L_(o);
  let f = '', p = 0;
  for (let h = 0; h < s.length; h += 1) { const m = s[h]; f += L_(o, p, m) + a[h]; p = m + 1; }
  return f + L_(o, p);
}
export function vinfoKey({ vuid = '', guid = '', cid = '', vid = '', flowid = '' }) {
  return (vuid || 'guest') + guid + cid + vid + flowid;
}
export function decryptProxyhttp(proxyhttp, { xs, vuid, guid, cid, vid, flowid }) {
  if (!proxyhttp || typeof proxyhttp.vinfo !== 'string') throw new Error('proxyhttp.vinfo missing');
  const enc = proxyhttp.enc;
  if (enc !== undefined && enc !== 1) throw new Error('unsupported vinfo enc ' + enc);
  const key = vinfoKey({ vuid, guid, cid, vid, flowid });
  const plain = decryptVinfo(proxyhttp.vinfo, key, xs);
  return JSON.parse(plain);
}
