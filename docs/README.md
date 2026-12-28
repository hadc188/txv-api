# txv-api 接口文档

本文档描述 `txv-api` 本地服务暴露的全部 HTTP 接口。返回格式与示例参考了常见音乐/视频 API 项目的文档风格：先给通用约定，再按功能分组逐接口列出**参数、请求示例、返回示例与字段说明**。

- 上游接口（tRPC 路径、`vinfo_proxy` 解密、登录流程等）见 [upstream-endpoints.md](upstream-endpoints.md)
- 返回码、状态枚举速查见 [ERRORCODES.md](ERRORCODES.md)

---

## 目录

- [通用约定](#通用约定)
  - [Base URL 与请求格式](#base-url-与请求格式)
  - [统一响应结构](#统一响应结构)
  - [HTTP 状态码](#http-状态码)
  - [认证与 Cookie](#认证与-cookie)
  - [清晰度 `defn` 枚举](#清晰度-defn-枚举)
  - [频道 `page_id` 预设](#频道-page_id-预设)
  - [示例与占位约定](#示例与占位约定)
- [服务信息与 Cookie 管理](#服务信息与-cookie-管理)
  - [GET /](#get-)
  - [GET /api](#get-api)
  - [GET /api/me](#get-apime)
  - [POST /api/cookie](#post-apicookie)
  - [POST /api/logout](#post-apilogout)
- [内容发现](#内容发现)
  - [GET /api/channels](#get-apichannels)
  - [GET /api/search](#get-apisearch)
  - [GET /api/hotrank](#get-apihotrank)
- [视频详情](#视频详情)
  - [GET /api/video/detail](#get-apivideodetail)
  - [GET /api/video/episodes](#get-apivideoepisodes)
- [播放与弹幕](#播放与弹幕)
  - [GET /api/play](#get-apiplay)
  - [GET /api/definition/auth](#get-apidefinitionauth)
  - [GET /api/danmaku](#get-apidanmaku)
- [登录（二维码）](#登录二维码)
  - [GET /api/login/qrcode](#get-apiloginqrcode)
  - [GET /api/login/qrcode/status](#get-apiloginqrcodestatus)
  - [POST /api/login/qrcode/exchange](#post-apiloginqrcodeexchange)
- [账号数据（观看历史 / 关注）](#账号数据观看历史--关注)
  - [GET /api/history](#get-apihistory)
  - [GET /api/following](#get-apifollowing)
  - [GET /api/attent/status](#get-apiattentstatus)
- [接口速查表](#接口速查表)

---

# 通用约定

## Base URL 与请求格式

```
http://127.0.0.1:8792
```

- 服务只监听 `127.0.0.1`，端口由环境变量 `PORT` 控制（默认 `8792`）。
- 除特别说明外，接口均为 `GET`，查询参数放在 URL 上（UTF-8，需要时 URL 编码）。
- `POST` 接口接受 JSON 请求体（`Content-Type: application/json`），请求体上限 256 KiB。
- 所有 `/api/*` 响应带 `Access-Control-Allow-Origin: *`，支持 `OPTIONS` 预检（返回 `204`）。
- 响应为 `application/json; charset=utf-8`，`Cache-Control: no-store`。
- 上游需要 `Origin: https://v.qq.com`、`Referer: https://v.qq.com/` 与桌面浏览器 UA，这些由服务端统一附加，调用方无需设置。

## 统一响应结构

成功：

```json
{ "ok": true, "data": { } }
```

失败：

```json
{ "ok": false, "error": "错误原因" }
```

- `data` 的结构因接口而异；部分接口的 `data` 是**上游原始结构**（如 `/api/history`、`/api/following` 的 `data` 为 `{ret,msg,data}`），字段说明中会明确标注。
- 失败时 `error` 为字符串：可能是本地校验信息，也可能是上游错误文本（如 `getPage ret=10401 unknow error.`）。

## HTTP 状态码

| 状态码 | 含义 | 出现场景 |
|---|---|---|
| `200` | 成功 | 包括二维码 exchange 返回 `success:false` 的业务失败（见该接口说明） |
| `204` | 预检成功 | `OPTIONS /api/*` |
| `400` | 参数错误 | 缺少必填参数、`page_context`/`page_params` 不是合法 JSON、Cookie 格式无效、`qr_code_id` 缺失 |
| `401` | 需要登录 | `/api/history` 本地未检测到会话，或上游返回 `ret=15006`；`/api/following` 上游返回 `ret=15006` |
| `404` | 未知路由 | 未定义的路径，或 `web/index.html` 缺失 |
| `405` | 方法不允许 | 对只支持 GET 的路径使用其他方法（`POST` 路径除外） |
| `502` | 上游/服务异常 | 上游返回非 0 `ret`、网络错误、解析失败、未捕获异常（部分参数校验错误也走这里，如 `/api/search` 空关键词返回 `error: "keyword required"`） |

## 认证与 Cookie

本服务没有独立的 API Key 或 Bearer Token，**登录态完全由 v.qq.com 的 Cookie 决定**。

### 匿名能力

频道、搜索、热榜、视频详情、选集、弹幕、清晰度鉴权、关注状态、二维码生成/轮询，以及播放地址解析（匿名最高 `shd` 720P）。

### 登录能力（需有效 Cookie）

`fhd` 1080P、观看历史、关注/订阅列表。登录态判定规则：Cookie 中存在 `v_vusession` 或 `vqq_vusession` 即为已登录（`/api/me` 的 `loggedIn`）。Cookie 是否真正有效由上游校验；过期后会得到 `ret=15006` 或清晰度被降级。

### Cookie 的三种来源（优先级从高到低）

1. 环境变量 `TXV_COOKIE`（启动时读取，优先于文件）
2. `POST /api/cookie` 写入的 `.data/cookie.txt`（按文件生效，无需重启；服务内存同步更新）
3. 手动放在 `.data/cookie.txt` 中的内容（启动时读取）

> 环境变量 `TXV_ANON=1` 会强制忽略全部 Cookie，用于测试匿名链路。
> 注意：`.data/cookie.txt` 只在进程启动时读取一次；若手动改文件需重启服务，推荐用 `POST /api/cookie` 热更新。

### 如何获取自己的 Cookie

在已登录 <https://v.qq.com/> 的浏览器标签页打开 DevTools Console：

```js
document.cookie.includes('v_vusession')   // 应为 true
copy(document.cookie)                      // 复制到剪贴板
```

然后导入：

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8792/api/cookie -ContentType 'application/json' -Body (@{cookie = (Get-Clipboard -Raw)} | ConvertTo-Json)
```

> Cookie 是个人凭证：仅保存在本机 `.data/`，请勿提交到 git 或分享。

## 清晰度 `defn` 枚举

| 值 | 含义（上游返回的 `cname` / 实测分辨率） | 说明 |
|---|---|---|
| `sd` | 标清（SD） | 路由声明支持；实测样片请求 `sd` 时上游选中了 `hd`，以返回的 `selectedQuality` 为准 |
| `hd` | 标清 480P（`标清;(480P)`，实测 864×486） | 匿名可用 |
| `shd` | 准高清 720P（`准高清;(720P)`，1280×720） | 匿名实测最高可用 |
| `fhd` | 高清SDR 1080P（`高清SDR;(1080P)`，1920×1080） | 需登录 Cookie 且账号具有对应权益；匿名请求会被降为 `shd` |

- `defn` 是“期望清晰度”，最终以返回的 `selectedQuality.name` 为准；上游可能因账号权益、片源本身上限而调整。
- 不传 `defn` 时使用上游默认清晰度。
- 4K / HDR / 杜比等更高档位未验证。

## 频道 `page_id` 预设

| 名称 | `page_id` | 名称 | `page_id` |
|---|---|---|---|
| 首页 | `100101` | 电视剧 | `100113` |
| 电影 | `100173` | 综艺 | `100109` |
| 动漫 | `100119` | 少儿 | `100150` |
| 纪录片 | `100105` | 体育 | `100103` |
| 生活 | `100114` | 音乐 | `100118` |
| 游戏 | `110507` | | |

## 示例与占位约定

- 示例中的 `vid`、`cid` 为公开视频的标识，可直接用于试调；其余如 `<vuid>`、`<nick>`、`<avatar-url>`、`<hls-url>`、`<qr_code_id>` 等尖括号内容均为**占位符**，实际返回会是真实值。
- 真实响应里的 `hlsUrl`、`lines[].url` 带有时效性签名，`flowid`、`qr_code_id`、`vuid`、昵称、头像等属于个人/会话数据，**不要原样贴到公开场合**。
- 本文档中的所有数值示例仅用于展示字段类型与结构，不保证与实时返回逐字一致。

---

# 服务信息与 Cookie 管理

## GET /

返回单文件网页版体验站（`web/index.html`），用于在浏览器中交互式体验频道、搜索、详情、选集、播放弹层与 Cookie 管理。

- **认证**：否
- **参数**：无
- **成功**：`200 text/html; charset=utf-8`，直接返回 HTML 文本（不是 JSON 包裹）
- **失败**：`web/index.html` 不存在时返回 `404 {"ok":false,"error":"web/index.html not found"}`
- **别名**：`/index.html`、`/ui`

```bash
curl -s http://127.0.0.1:8792/ | head
# 或在浏览器打开 http://127.0.0.1:8792/
```

## GET /api

返回本服务的接口清单（方法与路径、说明、示例参数）以及使用提示。

- **认证**：否
- **参数**：无
- **返回**：**直接返回对象，不使用 `ok/data` 包裹**

```bash
curl http://127.0.0.1:8792/api
```

```json
{
  "name": "txv-api",
  "description": "腾讯视频 Web API（第三方、本地、个人学习用）",
  "version": "1.1.0",
  "endpoints": [
    {
      "method": "GET",
      "path": "/api/channels",
      "desc": "频道页列表（匿名）",
      "params": { "page_id": "100101（可选，默认首页）", "page_context": "上一页返回的 page_context JSON（可选）", "appid": "3000010 | 3000005（可选）" }
    }
  ],
  "notes": [
    "所有 GET 接口返回 {\"ok\":true,\"data\":...} 或 {\"ok\":false,\"error\":\"...\"}",
    "Cookie：POST /api/cookie {\"cookie\":\"...\"}；或环境变量 TXV_COOKIE；或 .data/cookie.txt 自动读取",
    "匿名可看 + 播放到 720P(shd)；登录 Cookie 可达 1080P(fhd)",
    "网页版体验站：GET /"
  ]
}
```

> 示例仅展示数组第一项，实际 `endpoints` 含全部 17 个接口。

## GET /api/me

查看当前本地 Cookie 的登录状态与元信息。**只返回状态与昵称等展示字段，不返回 Cookie 原文或令牌。**

- **认证**：否
- **上游**：无（纯本地）

### 参数

无。

### 返回字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `loggedIn` | boolean | Cookie 是否包含 `v_vusession` 或 `vqq_vusession` |
| `cookieLength` | number | 当前加载的 Cookie 字符长度 |
| `vuid` | string | 账号 vuid（来自 `v_vuserid` 或 `vqq_vuserid`），匿名时为空 |
| `mainLogin` | string | 主登录方式：`qq` / `wx`（来自 Cookie `main_login`），匿名时为空 |
| `hasVideoGuid` | boolean | 是否存在设备标识 `video_guid` |
| `nick` | string | 昵称：优先取扫码登录缓存的 `.data/profile.json`，否则尝试解码 Cookie 中的 `qq_nick` / `wx_nick`；未登录为空 |
| `avatar` | string | 头像 URL：优先缓存，否则 `qq_head` / `wx_head`；仅接受 `http(s)://` 开头；未登录为空 |

### 请求示例

```bash
curl http://127.0.0.1:8792/api/me
```

已登录（示意值）：

```json
{
  "ok": true,
  "data": {
    "loggedIn": true,
    "cookieLength": 2880,
    "vuid": "<vuid>",
    "mainLogin": "qq",
    "hasVideoGuid": true,
    "nick": "<nick>",
    "avatar": "https://tvpic.gtimg.cn/head/<hash>/<vuid>"
  }
}
```

未登录 / 无 Cookie：

```json
{
  "ok": true,
  "data": {
    "loggedIn": false,
    "cookieLength": 0,
    "vuid": "",
    "mainLogin": "",
    "hasVideoGuid": false,
    "nick": "",
    "avatar": ""
  }
}
```

## POST /api/cookie

导入/更新本机 Cookie。会校验格式、写入 `.data/cookie.txt`（权限 `0600`），并立即在内存生效。

- **认证**：否
- **上游**：无（不做在线校验；由后续接口验证有效性）

### 请求体

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `cookie` | string | 是 | 完整的 Cookie 字符串：`name=value; name=value; ...`，来自 v.qq.com 登录后的 `document.cookie` |

若请求体不是合法 JSON，服务会尝试把整个原始文本当作 `cookie` 字段。也兼容字符串首尾的成对引号。

### 校验规则

- 非空、不含换行；
- 不能以 `$`、`{`、`[` 开头（防止把命令行/JSON 误当 Cookie）；
- 至少匹配一个 `name=value` Cookie 对；
- 不满足时返回 `400`，错误信息：`cookie 格式无效：应是在 v.qq.com 页面执行 copy(document.cookie) 得到的 name=value; name=value 字符串（当前内容看起来像命令文本 / 剪贴板不是 Cookie）`。

### 请求示例

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8792/api/cookie `
  -ContentType 'application/json' `
  -Body (@{ cookie = (Get-Clipboard -Raw) } | ConvertTo-Json) `
  | ConvertTo-Json -Depth 5
```

```bash
curl -X POST http://127.0.0.1:8792/api/cookie \
  -H 'Content-Type: application/json' \
  -d '{"cookie":"<完整 Cookie 字符串>"}'
```

```js
await fetch('http://127.0.0.1:8792/api/cookie', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ cookie: '<完整 Cookie 字符串>' }),
});
```

### 成功返回

```json
{ "ok": true, "data": { "loggedIn": true, "cookieLength": 2880 } }
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `loggedIn` | boolean | 新 Cookie 是否包含 `v_vusession` / `vqq_vusession`（不代表一定未过期） |
| `cookieLength` | number | 保存的 Cookie 长度 |

- 若新 Cookie 未包含会话（仅设备 Cookie），会清除本地 `.data/profile.json` 中旧的账号档案。

### 失败返回

缺少字段：

```json
{ "ok": false, "error": "body JSON {\"cookie\":\"...\"} required" }
```

格式无效（HTTP 400）：

```json
{
  "ok": false,
  "error": "cookie 格式无效：应是在 v.qq.com 页面执行 copy(document.cookie) 得到的 name=value; name=value 字符串（当前内容看起来像命令文本 / 剪贴板不是 Cookie）"
}
```

## POST /api/logout

退出登录：从本地 Cookie 中清除账号会话键，只保留设备上下文 Cookie，同时删除 `.data/profile.json`。

- **认证**：否（本地操作）
- **上游**：无（只改本地；如需上游会话失效请在腾讯视频官网退出）

### 参数

无请求体。

### 请求示例

```bash
curl -X POST http://127.0.0.1:8792/api/logout
```

### 成功返回

```json
{
  "ok": true,
  "data": { "loggedIn": false, "cookieLength": 1521, "keptDeviceCookie": true }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `loggedIn` | boolean | 清除会话后是否仍为登录态（正常为 `false`） |
| `cookieLength` | number | 保留的设备 Cookie 长度 |
| `keptDeviceCookie` | boolean | 是否保留了 `video_guid` |

> 保留的设备标识可用于匿名请求和再次登录；`v_vusession`、`v_vuserid`、`vqq_*` 会话/账号键会被移除。

---

# 内容发现

## GET /api/channels

获取频道页的视频列表（上游 `PageService/getPage` 的 `channel` 模式）。返回整理后的扁平 `items`、分页上下文和原始卡片。

- **认证**：匿名
- **上游**：`POST https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getPage`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `page_id` | string | 否 | `100101` | 频道 ID，见[频道 `page_id` 预设](#频道-page_id-预设) |
| `page_context` | string(JSON) | 否 | 无 | 上一页返回的 `page_context` 对象序列化并 URL 编码；非法 JSON 返回 400 `page_context must be JSON` |
| `appid` | string | 否 | `3000010` | `3000010`（PC Web）或 `3000005`（客户端；会附加 `vversion_platform=16`、`app_version`） |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/channels?page_id=100101"
```

翻页（PowerShell，自动 URL 编码）：

```powershell
$r = Invoke-RestMethod "http://127.0.0.1:8792/api/channels?page_id=100101"
$ctx = $r.data.page_context | ConvertTo-Json -Depth 20 -Compress
Invoke-RestMethod "http://127.0.0.1:8792/api/channels?page_id=100101&page_context=$([uri]::EscapeDataString($ctx))"
```

```js
const r = await fetch('http://127.0.0.1:8792/api/channels?page_id=100101').then(r => r.json());
if (r.data.has_next_page) {
  const ctx = encodeURIComponent(JSON.stringify(r.data.page_context));
  const next = await fetch(`http://127.0.0.1:8792/api/channels?page_id=100101&page_context=${ctx}`).then(r => r.json());
}
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "page_id": "100101",
    "appid": "3000010",
    "has_next_page": true,
    "page_context": { "...": "上游分页上下文，原样回传" },
    "card_types": { "pc_carousel": 1, "pc_shelves": 1, "pc_chasing": 1, "pc_video": 2, "pc_card_ad": 1 },
    "items": [
      {
        "cid": "mzc00200aaogpgh",
        "vid": "f4100r5o4oe",
        "title": "仙逆",
        "subtitle": "",
        "pic": "https://tv.puui.qpic.cn/tv/0/mz_tv_image_frontend_<hash>/0",
        "kind": ""
      }
    ],
    "raw": [ "…上游 CardList 原始卡片…" ]
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `page_id` | string | 请求的频道 ID |
| `appid` | string | 请求使用的 appid |
| `has_next_page` | boolean | 上游是否还有下一页 |
| `page_context` | object \| null | 分页上下文，翻页时原样传回 `page_context` 参数 |
| `card_types` | object | 各卡片类型（`CardList[].type`）出现次数统计 |
| `items` | array | 从卡片树递归提取并去重的视频项 |
| `items[].cid` | string | 专辑/剧集 ID，可能为空 |
| `items[].vid` | string | 视频 ID，可直接用于详情/播放 |
| `items[].title` | string | 标题（已去除 HTML 标签） |
| `items[].subtitle` | string | 副标题/推荐语，可能为空 |
| `items[].pic` | string | 封面图 URL（`http://` 已升级为 `https://`） |
| `items[].kind` | string | 内容类型名（上游 `vid_type_name`/`video_type`），可能为空 |
| `raw` | array | 上游原始 `CardList`，供需要自定义解析时使用 |

> 注：上例中 `card_types` 的值为示意；`raw` 体积较大（实测首页约 218 KB）。

### 失败返回

```json
{ "ok": false, "error": "page_context must be JSON" }
```

```json
{ "ok": false, "error": "getPage ret=10401 unknow error." }
```

## GET /api/search

关键词搜索视频（上游 `MultiTerminalSearch/MbSearch`）。

- **认证**：匿名（服务端自动带 `Origin`/`Referer: https://v.qq.com`，缺少会被上游以 `ret=35013` 拒绝）
- **上游**：`POST https://pbaccess.video.qq.com/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vversion_platform=16`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `keyword` | string | 是 | 无 | 搜索关键词（别名 `q`）；空值会返回 `error: "keyword required"` |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/search?keyword=%E4%B8%89%E4%BD%93"
```

```js
const r = await fetch('http://127.0.0.1:8792/api/search?keyword=' + encodeURIComponent('三体')).then(r => r.json());
console.log(r.data.totalNum, r.data.items.map(x => x.vid));
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "keyword": "三体",
    "totalNum": 400,
    "count": 30,
    "items": [
      {
        "vid": "k31984rg590",
        "cid": "",
        "title": "【三体2·黑暗森林·预告】面壁者罗辑，我是你的破壁人",
        "subtitle": "电视剧 · 6.6万播放",
        "pic": "https://puui.qpic.cn/vpic_cover/k31984rg590/k31984rg590_hz.jpg/496",
        "kind": "电视剧",
        "durationSec": 174,
        "uploader": "土豆是个烂编剧"
      }
    ]
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `keyword` | string | 实际查询词（已 trim） |
| `totalNum` | number \| null | 上游 `normalList.totalNum`，原始命中总数（含未清洗项） |
| `count` | number | 清洗后 `items` 的数量（去掉无 `vid` 的项） |
| `items[].vid` | string | 视频 ID（优先 `videoDoc.vid`，否则从 `dataKey` 中解析 `vid=`） |
| `items[].cid` | string | 专辑 ID，**搜索结果里经常为空串**；详情/播放接口只用 `vid` 也可工作 |
| `items[].title` | string | 标题（去 HTML 标签） |
| `items[].subtitle` | string | `typeName · views`，如 `电视剧 · 6.6万播放` |
| `items[].pic` | string | 封面 URL |
| `items[].kind` | string | 内容类型名 |
| `items[].durationSec` | number | 时长（秒），来自 `videoDoc.timeLong`，未知为 0 |
| `items[].uploader` | string | 上传者/来源，可能为空 |

> `totalNum`（400）与 `count`（30）不一致属正常：上游原始列表含无 `vid` 的推广/合辑项，且 `totalNum` 是上游口径。

### 失败返回

```json
{ "ok": false, "error": "keyword required" }
```

```json
{ "ok": false, "error": "MbSearch ret=35013 unknow error." }
```

## GET /api/hotrank

获取热搜/热榜（上游 `HotRankServantHttp/HotRankHttp`）。

- **认证**：匿名
- **上游**：`POST https://pbaccess.video.qq.com/trpc.videosearch.hot_rank.HotRankServantHttp/HotRankHttp`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `page_num` | number | 否 | `0` | 页码 |
| `page_size` | number | 否 | `10` | 每个榜单返回条数 |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/hotrank?page_num=0&page_size=10"
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "tabs": [
      {
        "name": "热搜",
        "id": "0",
        "totalSize": 147,
        "items": [
          { "title": "哈利·波特与魔法石" },
          { "title": "现在就出发 第4季" },
          { "title": "喜人奇妙夜 第3季" }
        ]
      }
    ]
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `tabs` | array | 上游 `navItemList` 映射后的榜单列表 |
| `tabs[].name` | string | 榜单名称（实测 8 个 tab：热搜/电视剧/电影/综艺/动漫/少儿/纪录片/游戏） |
| `tabs[].id` | string | 榜单 tab ID |
| `tabs[].totalSize` | number \| null | 该榜条目总数，上游未给时为 `null` |
| `tabs[].items[].title` | string | 榜单项标题（当前仅提取标题） |

> 实测 `page_size=10` 时通常只有“热搜”“电视剧”等 tab 有内容；该接口只返回标题，不解析跳转链接/热度值。

### 失败返回

```json
{ "ok": false, "error": "HotRankHttp ret=... unknow error." }
```

---

# 视频详情

## GET /api/video/detail

获取视频/专辑详情：标题、简介、封面、年份、地区、类型、评分、演员、正片剧集列表、其他季、章节与页面模块。服务端会先抓取详情页 HTML 提取 `xs`（后续仅 `play` 需要），再调用 `getPage` 的 `desk_detail` 模式并整理字段。

- **认证**：匿名
- **上游**：`GET https://v.qq.com/x/cover/{cid}/{vid}.html`（或 `https://v.qq.com/x/page/{vid}.html`，解析 `__STARTUP_CONFIG__.vinfoConfig.xs` / `vinfoProxyDomain`）→ `POST PageService/getPage?video_appid=3000010&vversion_platform=2&vversion_name=8.5.96&vdevice_guid=<随机32位hex>`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `vid` | string | 是 | 无 | 视频 ID；缺失返回 400 `vid required` |
| `cid` | string | 否 | 空 | 专辑/剧集 ID；可空，传了会用于构造封面详情页 URL，并在 `episodes` 缺失时作为回退值 |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/video/detail?vid=k31984rg590"
curl "http://127.0.0.1:8792/api/video/detail?cid=mzc00200aaogpgh&vid=k31984rg590"
```

### 成功返回

以下为实测公开视频 `k31984rg590` 的真实结构（封面 URL 用占位代替）：

```json
{
  "ok": true,
  "data": {
    "cid": "",
    "vid": "k31984rg590",
    "title": "三体2·黑暗森林",
    "subtitle": "",
    "description": "",
    "cover": "<cover-url>",
    "coverVertical": "<cover-vertical-url>",
    "year": "",
    "area": "",
    "genres": "2",
    "tags": [],
    "score": { "video": "", "douban": "" },
    "actors": [],
    "episodeAll": "2",
    "detailInfo": "8个月前",
    "hot": "",
    "updateInfo": null,
    "episodes": [
      {
        "index": 0,
        "cid": "mzc003vderbsirf",
        "vid": "k31984rg590",
        "title": "【三体2·黑暗森林·预告】面壁者罗辑，我是你的破壁人",
        "durationSec": 174,
        "pic": "<pic-url>",
        "full": false
      },
      {
        "index": 1,
        "cid": "mzc003vderbsirf",
        "vid": "k3199342ekr",
        "title": "【三体2·黑暗森林·预告】面壁者罗辑，我是你的破壁人（2）",
        "durationSec": 124,
        "pic": "<pic-url>",
        "full": false
      }
    ],
    "seasons": [],
    "sections": [],
    "modules": [
      { "type": "pc_introduction", "title": "" },
      { "type": "pad_star_introduction", "title": "" },
      { "type": "medium_video_cp_module", "title": "" },
      { "type": "pc_detail_tabs", "title": "3tab" },
      { "type": "pc_web_episode_list", "title": "专辑列表" }
    ]
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `cid` | string | 调用方传入的 cid（可能为空串；每集自己的 cid 在 `episodes[].cid`） |
| `vid` | string | 调用方传入的 vid |
| `title` | string | 标题 |
| `subtitle` | string | 副标题（上游为“简介”时置空） |
| `description` | string | 简介（`cover_description` / `column_description` / `video_description`，已去 HTML） |
| `cover` | string | 横版封面 URL（`new_pic_hz` / `new_pic_vt`） |
| `coverVertical` | string | 竖版封面 URL（`new_pic_vt`） |
| `year` | string | 年份 |
| `area` | string | 地区 |
| `genres` | string | 类型（上游 `main_genres` / `type`） |
| `tags` | any | 标签数组（来自 `tag_list`，缺失时回退 `poi_infos`，可能为 `[]`） |
| `score` | object | `{ video: 视频评分字符串, douban: 豆瓣评分字符串 }`，无评分为空串 |
| `actors` | string[] | 演员/嘉宾姓名列表（上游 `star_list[].name`） |
| `episodeAll` | string | 上游 `episode_all`，总集数（字符串） |
| `detailInfo` | string | 详情补充信息（如“8个月前”/更新时间），已去 HTML |
| `hot` | string | 热度值（`hot_num`），可能为空 |
| `updateInfo` | object \| null | 更新信息（来自 `matrix_infos.updated_info`） |
| `episodes` | array | 正片/预告剧集列表，按 `index` 升序 |
| `episodes[].index` | number | 排序索引（`card_render@item_idx`），从 0 开始，可能不连续 |
| `episodes[].cid` | string | 该集所属专辑 cid |
| `episodes[].vid` | string | 该集 vid，可直接用于 `/api/play` |
| `episodes[].title` | string | 该集标题（已去 HTML） |
| `episodes[].durationSec` | number | 时长（秒） |
| `episodes[].pic` | string | 该集封面图 |
| `episodes[].full` | boolean | 是否正片（上游 `c_full === "1"`） |
| `seasons` | array | 其他季/版本：`{ title, selected, pageContext }` |
| `sections` | array | 正片/花絮/预告等章节：`{ title, selected, pageContext }` |
| `modules` | array | 页面模块列表：`{ type, title }`（如 `pc_introduction`、`pc_detail_tabs`） |

- `seasons[].pageContext` / `sections[].pageContext` 是上游返回的字符串上下文，当前版本**未封装**按季/章节切换；可留给前端扩展。
- 服务端内部用于 `play` 的 `_page`（含 `xs`、`vinfoProxyDomain`）不会出现在响应中。

### 缓存

- 详情结果按 `cid:vid` 在内存中缓存 **5 分钟**（`/api/video/detail` 与 `/api/video/episodes` 共用）；过期后自动重新请求上游。

### 失败返回

```json
{ "ok": false, "error": "vid required" }
```

```json
{ "ok": false, "error": "detail ret=10401 unknow error." }
```

```json
{ "ok": false, "error": "xs not found in https://v.qq.com/x/page/<vid>.html" }
```

## GET /api/video/episodes

只返回剧集/季/章节信息，是 `/api/video/detail` 的轻量视图（内部共用同一份抓取与 5 分钟缓存）。

- **认证**：匿名
- **上游**：同 `/api/video/detail`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `vid` | string | 是 | 无 | 视频 ID |
| `cid` | string | 否 | 空 | 专辑 ID，可空 |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/video/episodes?vid=k31984rg590"
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "cid": "",
    "vid": "k31984rg590",
    "title": "三体2·黑暗森林",
    "episodeAll": "2",
    "episodes": [
      {
        "index": 0,
        "cid": "mzc003vderbsirf",
        "vid": "k31984rg590",
        "title": "【三体2·黑暗森林·预告】面壁者罗辑，我是你的破壁人",
        "durationSec": 174,
        "pic": "<pic-url>",
        "full": false
      }
    ],
    "seasons": [],
    "sections": []
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `cid` | string | 传入的 cid |
| `vid` | string | 传入的 vid |
| `title` | string | 标题 |
| `episodeAll` | string | 总集数（上游字符串） |
| `episodes` | array | 剧集列表，字段同 `/api/video/detail` |
| `seasons` | array | 季/版本上下文，`{ title, selected, pageContext }` |
| `sections` | array | 章节上下文，`{ title, selected, pageContext }` |

### 失败返回

同 `/api/video/detail`（400 `vid required`，或 502 上游错误）。

---

# 播放与弹幕

## GET /api/play

解析播放地址：抓取详情页取 `xs` 与 `vinfoProxyDomain` → 调 `vinfo_proxy` → 用 `lib/vinfo.mjs` 解密 `proxyhttp` 密文 → 输出选中清晰度、可选清晰度、HLS 线路与 m3u8。

- **认证**：匿名可用（最高 `shd` 720P）；带登录 Cookie 且账号有权益可达 `fhd` 1080P
- **上游**：`POST https://{vinfoProxyDomain}/vinfo_proxy`（实测 host 为 `vd6.l.qq.com`）

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `vid` | string | 是 | 无 | 视频 ID；缺失返回 400 `vid required` |
| `cid` | string | 否 | 空 | 专辑 ID；可空（会用于构造详情页 URL、生成解密 key） |
| `defn` | string | 否 | 空 | 期望清晰度：`sd` / `hd` / `shd` / `fhd`；不传用上游默认。匿名请求 `fhd` 会被降为 `shd` |

### 解密原理（简述）

- `vinfo_proxy` 请求体包含 `cid`、`vid`、`vqqcookie`、`playParams: {}`、`vinfoParams`（含 `href`、`playerVersion`、`vinfoProtoVer` 等，传了 `defn` 才有 `defn`）。
- `vqqcookie` 匿名时只需 `vqq_vusession` 风格的占位值 `vqq_vusession=<随机 hex>`；`vinfoParams.href` 使用实际详情页 URL。
- 响应 `data.proxyhttp` 中 `enc=1` 的密文用网页播放器同款解密例程还原（`lib/vinfo.mjs` 是该 JS 算法的 Node 移植，**不是标准 AES**）；key = `(vuid || 'guest') + video_guid + cid + vid + flowid`，salt 来自详情页 `vinfoConfig.xs`。详细字段见 [upstream-endpoints.md](upstream-endpoints.md#vinfo_proxy-播放信息解析)。

### 请求示例

```bash
# 匿名（默认清晰度）
curl "http://127.0.0.1:8792/api/play?vid=k31984rg590"

# 指定 720P
curl "http://127.0.0.1:8792/api/play?vid=k31984rg590&defn=shd"

# 登录后请求 1080P（需 cid 时一起传）
curl "http://127.0.0.1:8792/api/play?cid=mzc00200aaogpgh&vid=<fhd-vid>&defn=fhd"
```

### 成功返回（登录态 `fhd` 示意）

```json
{
  "ok": true,
  "data": {
    "cid": "<cid>",
    "vid": "<vid>",
    "title": "<视频标题>",
    "cover": "https://puui.qpic.cn/...",
    "selectedQuality": {
      "id": 321004,
      "name": "fhd",
      "cname": "高清SDR;(1080P)",
      "resolution": "1080P",
      "bandwidth": 1759577,
      "width": 1920,
      "height": 1080
    },
    "qualities": [
      { "id": 321002, "name": "hd",  "cname": "标清;(480P)",     "resolution": "480P",  "width": 864,  "height": 486,  "bandwidth": 665432,  "vfps": 30, "drm": 0, "selected": false },
      { "id": 321003, "name": "shd", "cname": "准高清;(720P)",   "resolution": "720P",  "width": 1280, "height": 720,  "bandwidth": 854196,  "vfps": 25, "drm": 0, "selected": false },
      { "id": 321004, "name": "fhd", "cname": "高清SDR;(1080P)", "resolution": "1080P", "width": 1920, "height": 1080, "bandwidth": 1759577, "vfps": 25, "drm": 0, "selected": true }
    ],
    "hlsUrl": "https://ltscsy.qq.com/<signed-path>/<file>.m3u8?<expiring-query>",
    "lines": [
      {
        "url": "https://ltscsy.qq.com/<signed-path>/<file>.m3u8?<expiring-query>",
        "hlsUrl": "https://ltscsy.qq.com/<signed-path>/<file>.m3u8?<expiring-query>",
        "vt": 2680,
        "hls": { "pt": "<relative-hls-path>" }
      }
    ],
    "m3u8Inline": "#EXTM3U\n#EXT-X-VERSION:3\n…",
    "durationSec": 7648.04,
    "sizeBytes": 1840150016,
    "drm": 1,
    "enc": "0",
    "loginFlag": 6,
    "loggedIn": true,
    "flowid": "<flowid>"
  }
}
```

> 以上 id、带宽、`vfps`、`durationSec` 等数值为示意（取自实测量级），不同视频/清晰度会变化；`lines` 示例只列 1 条，实测该视频返回 4 条 CDN 线路。签名 URL 已用占位符替换。

### 返回字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `cid` | string | 专辑 ID（上游返回的 `vl.vi[0].cid`，缺失回退入参） |
| `vid` | string | 视频 ID（上游返回的 `vl.vi[0].vid`，缺失回退入参） |
| `title` | string | 视频标题（上游 `videoInfo.c_title_output` / `c_title_detail` / `title`） |
| `cover` | string | 封面 URL |
| `selectedQuality` | object \| null | 上游选中清晰度（`fl[]` 中 `sl === 1` 的项，否则第一项）；字段 `id,name,cname,resolution,bandwidth,width,height` |
| `qualities` | array | 所有可选清晰度；字段 `id,name,cname,resolution,width,height,bandwidth,vfps,drm,selected` |
| `hlsUrl` | string | **首选线路的 HLS m3u8 地址**（`lines[0].hlsUrl`），可直接交给 HLS 播放器；可能为空串 |
| `lines` | array | 所有播放线路（实测 4 条）；字段见下 |
| `lines[].url` | string | 上游返回的原始播放地址 |
| `lines[].hlsUrl` | string | 该线路的 m3u8 地址：有内嵌 m3u8 时等于 `url`；否则由 `hls.pt` 相对 `url` 解析得到；若 `url` 本身是 `.m3u8` 则用 `url` |
| `lines[].vt` | number | 视频类型/线路类型码（上游 `vt`，实测如 2680、7532 等） |
| `lines[].hls` | object \| null | 上游原始 HLS 信息对象（如 `pt`），无则为 `null` |
| `m3u8Inline` | string? | **可选字段**：上游 `vl.vi[0].ul.m3u8` 内嵌的 m3u8 文本，存在才返回。实测登录态 1080P 的 2 小时综艺返回了完整 147063 字符文本；匿名预告片样片该字段不存在 |
| `durationSec` | number \| null | 时长（秒，上游 `td`） |
| `sizeBytes` | number \| null | 文件大小（字节，上游 `fs`；约 1.755 GB 对应 `1840150016` 一类） |
| `drm` | number | 上游 `drm` 字段（实测正片为 `1`，但 m3u8 仍是明文 HLS、无 `EXT-X-KEY`，TS 可直接拉取） |
| `enc` | string | 上游加密标记（实测 `"0"`） |
| `loginFlag` | number | 上游 `vi.login` 字段（实测登录态 `6`）；其取值含义未完全逆向，仅作透传 |
| `loggedIn` | boolean | 本地本次请求是否识别为登录态 |
| `flowid` | string | 上游返回的 flowid（用于解密 key 派生），后续若做分片密钥请求可能需要 |

### 实测结果（2026-12-28）

| 场景 | 匿名 | 登录 Cookie（会员权益账号） |
|---|---|---|
| 请求 `defn=fhd` | 返回 `shd` 1280×720 | 返回 `fhd` 1920×1080，1759577 bps |
| 可选清晰度 | `hd` / `shd` / `fhd`（fhd 不可选） | `hd` / `shd` / `fhd`（fhd 选中） |
| m3u8 | 明文、无 `#EXT-X-KEY`、无 `#EXT-X-MAP` | 147063 字符、777 个分片、无 KEY/MAP |
| 首段 TS | HTTP 200、`video/MP2T`、首字节 `0x47`（约 165 KB） | HTTP 200、`video/MP2T`、首字节 `0x47` |
| 字节大小 | — | `sizeBytes` ≈ 1.755 GB（`1840150016`），`durationSec` 7648.04 |

### 使用返回的 HLS

```bash
# ffplay（需要带 Referer，否则部分 CDN 可能 403）
ffplay -headers "Referer: https://v.qq.com/

" "<hlsUrl>"

# mpv
mpv --http-header-fields="Referer: https://v.qq.com/" "<hlsUrl>"

# 或直接把 m3u8Inline 保存为本地 .m3u8 后播放（分片仍是远程地址）
```

- `hlsUrl`/`lines[].url` **有时效性和签名**，不能长期缓存或分享。
- 若 `m3u8Inline` 存在，可不请求 `hlsUrl` 直接拿文本；否则请 `GET hlsUrl`（带上 `Referer: https://v.qq.com/`）并解析分片列表。
- 播放器需支持 HLS；本项目不附带播放器、不代理/转发视频流。

### 失败返回

```json
{ "ok": false, "error": "vid required" }
```

```json
{ "ok": false, "error": "vinfo_proxy ret=... msg=..." }
```

```json
{ "ok": false, "error": "vinfo_proxy errCode=..." }
```

> 若上游调整了 `xs`、域名或加密方式，会表现为 `xs not found` / 解密失败 / `vinfo_proxy bad json` 等 502 错误。

## GET /api/definition/auth

查询指定视频在某清晰度下当前 Cookie 是否有播放权限（上游 `DefinitionService/getVideoDefinitionAuthInfo`）。可用来判断“为什么 fhd 被降级/不可播”。

- **认证**：匿名可调（通常返回 `2`）；带登录 Cookie 时反映账号权益
- **上游**：`POST https://vip.video.qq.com/rpc/com.tencent.qqlive.protocol.pb.DefinitionService/getVideoDefinitionAuthInfo`，body `{action_type:"0", video_info:{vid, definitionKey}, platform:"16"}`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `vid` | string | 是 | 无 | 视频 ID |
| `defn` | string | 否 | `fhd` | 要查询的清晰度 key，如 `hd` / `shd` / `fhd` |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/definition/auth?vid=k31984rg590&defn=fhd"
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "vid": "<vid>",
    "definitionKey": "fhd",
    "pay_info_status": 1,
    "canPlay": true,
    "raw": {
      "video_info": { "...": "..." },
      "pay_info_status": 1,
      "player_toast": "",
      "pay_operation": { "...": "..." },
      "pc_window_url": "<...>",
      "pc_window_type": 0,
      "open_vip_url": "<...>",
      "pay_toast": "",
      "env": "...",
      "fail_action": 0,
      "suc_action": 0,
      "vip_definition_toast": "",
      "vip_privilege_tips": "",
      "vv_bot_auth_info": { "...": "..." }
    }
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `vid` | string | 查询的 vid |
| `definitionKey` | string | 查询的清晰度 key |
| `pay_info_status` | number | 上游权限状态：**`1` 可播**；**`2` 不可播**（匿名请求 fhd 实测为 2，有权益登录态实测为 1） |
| `canPlay` | boolean | 本地计算：`pay_info_status === 1` |
| `raw` | object | 上游 `getVideoDefinitionAuthInfo` 的完整返回（含提示文案、VIP 引导链接等，字段随上游变化） |

- 匿名实测 `fhd` → `pay_info_status: 2`；登录且可播 → `1`。
- 无权限时 `raw` 中的 `open_vip_url`、`vip_definition_toast` 等可能给出开通/升级提示。
- 其他 `pay_info_status` 取值当前未遇到；`canPlay` 只认 `1`。

### 失败返回

```json
{ "ok": false, "error": "vid required" }
```

```json
{ "ok": false, "error": "HTTP ... https://vip.video.qq.com/...": ... }
```

## GET /api/danmaku

拉取弹幕：先取基址（分段索引），再按起始时间取前 N 个分段。匿名可用。

- **认证**：匿名
- **上游**：
  - `GET https://dm.video.qq.com/barrage/base/{vid}`
  - `GET https://dm.video.qq.com/barrage/segment/{vid}/{segment_name}`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `vid` | string | 是 | 无 | 视频 ID |
| `max_segments` | number | 否 | `2` | 最多拉取前几个分段（按 `segment_start` 升序）；小于 1 按 1 处理，非数字按 2 处理 |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/danmaku?vid=<vid>&max_segments=2"
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "vid": "<vid>",
    "total": 0,
    "segmentCount": 255,
    "segmentSpan": 30000,
    "segments": [
      {
        "name": "t/v1/0/30000",
        "start": 0,
        "items": [
          {
            "content": "<弹幕文本>",
            "time_offset": "<相对时间，毫秒字符串>",
            "nick": "<发送者昵称>",
            "up_count": 0,
            "…": "上游 barrage_list 的其余原始字段"
          }
        ]
      },
      { "name": "t/v1/30000/30000", "start": 30000, "items": [ "…" ] }
    ]
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `vid` | string | 视频 ID |
| `total` | number | 基址接口返回的 `total`；实测常为 `0`，**不代表没有弹幕**，实际数量以各分段 `items` 为准 |
| `segmentCount` | number | 基址 `segment_index` 的键数量（实测某 2 小时综艺为 255 段） |
| `segmentSpan` | number | 每段覆盖的时长（毫秒），实测 `30000`（30 秒） |
| `segments` | array | 按 `start` 升序的前 `max_segments` 个分段 |
| `segments[].name` | string | 分段名，如 `t/v1/0/30000` |
| `segments[].start` | number | 分段起始时间（毫秒，`segment_start`） |
| `segments[].items` | array | 上游 `barrage_list` 原样返回；常见字段 `content`、`time_offset`、`nick`、`up_count` 等 |
| `segments[].error` | string | 某分段单独失败时不抛整请求，而是该项带 `error` 字段（无 `items`） |

- 示例中的分段数量、`items` 条数为实测规模（某综艺前两段分别 489 / 186 条）；`time_offset` 保留上游字符串类型。
- 若要全部弹幕，可循环调用并逐步增大 `max_segments`（每段一次上游请求）。

### 失败返回

```json
{ "ok": false, "error": "vid required" }
```

```json
{ "ok": false, "error": "HTTP 404 https://dm.video.qq.com/barrage/base/...": ... }
```

---

# 登录（二维码）

> 登录方式总览（扫码 / 手机号验证码 / QQ OAuth / 微信 OAuth）以及手机号登录的请求结构，见 [upstream-endpoints.md](upstream-endpoints.md#登录方式)。
> **最简单稳定的登录态获取方式仍是[从浏览器导入 Cookie](#post-apicookie)**；这里的二维码接口适合想做自动化登录的场景。

## GET /api/login/qrcode

生成腾讯视频 App 扫码登录用的二维码 ID。

- **认证**：不需要登录，但**需要 v.qq.com 页面上下文 Cookie**（如 `video_guid`、qimei 相关设备指纹等）。服务会先尝试用当前 Cookie 调用；若无 `data`，会自动请求一次 `https://v.qq.com/` 收集 `Set-Cookie`、补齐随机 `video_guid` 后重试一次。
- **上游**：`POST https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/GenQRCode?video_appid=3000005&vversion_platform=16`，body `{ qrcode_id_type: 1, last_qr_code_id: "" }`

### 参数

无。

### 请求示例

```bash
curl http://127.0.0.1:8792/api/login/qrcode
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "ret": 0,
    "msg": "",
    "data": {
      "qr_code_id": "<qr_code_id>",
      "expire_time": "<unix-seconds>"
    }
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `data.ret` | number | 上游返回码，`0` 成功 |
| `data.msg` | string | 上游消息 |
| `data.data.qr_code_id` | string | 二维码 UUID，用于轮询状态与换取会话 |
| `data.data.expire_time` | string | 过期时间（Unix 秒字符串） |
| `data.note` | string? | 仅在未拿到二维码时出现：`未返回二维码：页面 Cookie 上下文不足，可在「Cookie 导入」里粘贴浏览器 Cookie 后重试` |

### 如何把 `qr_code_id` 变成可扫描的二维码

本接口返回的是 `qr_code_id`，**不是二维码图片**。根据 v.qq.com 登录页前端代码，App 扫码实际编码的内容是：

```
https://m.v.qq.com/z/app/auth-page/index.html?qr_code_id=<qr_code_id>&qr_expire_at=<expire_time>&ovscroll=1&hideLoading=1&hideMoreButton=1
```

（登录页还会附加 `_pc` 平台参数与 `_env`，按端取值；以上参数已足够说明格式。）前端需要把该 URL 渲染成二维码图片给腾讯视频 App 扫描；交换会话时服务端只需 `qr_code_id`，不需要二维码图片本身。

### 失败 / 未返回二维码

上游可能返回 `ret=0` 但无 `data`（通常为空 Cookie 或页面上下文不足）：

```json
{
  "ok": true,
  "data": {
    "ret": 0,
    "msg": "",
    "data": null,
    "note": "未返回二维码：页面 Cookie 上下文不足，可在「Cookie 导入」里粘贴浏览器 Cookie 后重试"
  }
}
```

若上游请求本身抛错（网络/超时），返回 `502 {"ok":false,"error":"..."}`。

## GET /api/login/qrcode/status

轮询二维码扫描/确认状态。

- **认证**：同 `/api/login/qrcode`（使用本地 Cookie）
- **上游**：`POST https://pbaccess.video.qq.com/trpc.anywhere_door.account.QRCode/QRCodeStatus?video_appid=3000005&vversion_platform=16`，body `{ qr_code_id }`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `qr_code_id` | string | 是 | 无 | `/api/login/qrcode` 返回的二维码 ID；缺失返回 400 `qr_code_id required` |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/login/qrcode/status?qr_code_id=<qr_code_id>"
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "ret": 0,
    "msg": "",
    "data": { "status": 1 }
  }
}
```

| `status` | 含义 | 建议动作 |
|---|---|---|
| `0` | WAITING | 等待（一般刚生成时的初始态） |
| `1` | PENDING | 等待用户扫码 |
| `2` | SCANNED | 已扫码，等待用户在 App 内确认 |
| `3` | CONFIRMED | 已确认，**此时调用 `/api/login/qrcode/exchange`** |
| `4` | CANCELED | 用户取消 |
| `5` | USED | 二维码已被使用 |
| `6` | EXPIRED | 已过期，需要重新生成 |

> 状态枚举来自 v.qq.com 登录页前端代码（`WAITING/PENDING/SCANNED/CONFIRMED/CANCELED/USED/EXPIRED`）；实测新建二维码轮询返回 `status: 1`。`data` 可能为 `null`（上游未返回数据时），此时结合 `ret/msg` 判断。

### 失败返回

```json
{ "ok": false, "error": "qr_code_id required" }
```

## POST /api/login/qrcode/exchange

二维码状态为 `3`（CONFIRMED）后，用 `qr_code_id` 向官方 `WebAccount/Login` 换取会话（`vusession` / `vuid`），合并写入本机 Cookie 并缓存昵称头像。

- **认证**：无需登录，但依赖生成二维码时本地已有的设备 Cookie（`video_guid` 等）
- **上游**：`POST https://pbaccess.video.qq.com/trpc.anywhere_door.account.WebAccount/Login?video_appid=3000005`
- **验证状态**：✅ 已实现并做了语法/接口级检查；⚠️ **未完成端到端实际扫码验证**（需要真实腾讯视频 App 扫码确认）。请把首次实测结果反馈到 issue。

### 请求体

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `qr_code_id` | string | 是 | 已确认二维码的 ID；缺失返回 400 `qr_code_id required` |

### 请求示例

```bash
curl -X POST http://127.0.0.1:8792/api/login/qrcode/exchange \
  -H 'Content-Type: application/json' \
  -d '{"qr_code_id":"<qr_code_id>"}'
```

```js
const r = await fetch('http://127.0.0.1:8792/api/login/qrcode/exchange', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ qr_code_id: '<qr_code_id>' }),
}).then(r => r.json());
console.log(r.data.success, r.data.vuid, r.data.nick);
```

### 上游请求结构（实现细节）

```json
{
  "main_login": "",
  "device_info": {
    "platform": "16",
    "guid": "<video_guid>",
    "appid": "3000005",
    "version": "8.5.96",
    "dev_brand": "",
    "dev_model": ""
  },
  "login_request": {
    "login_type": 4,
    "sign_info": { "sign": "", "original_data": "", "h38": "<cookie 中的 h38/qimei 值>", "qimei36": "<cookie 中的 qimei36>" },
    "qr_code_login_request": {
      "qr_code_id": "<qr_code_id>",
      "qq_app_id": "101716155",
      "wx_app_id": "wx48a35671e49b6b57"
    }
  }
}
```

> `qq_app_id` / `wx_app_id` 为登录页公开的客户端常量；`login_type: 4` 表示 App 扫码（`1=THIRD, 2=PHONE, 3=FVIP, 4=APP_QRCODE`）。

### 成功返回

```json
{
  "ok": true,
  "data": {
    "success": true,
    "loggedIn": true,
    "vuid": "<vuid>",
    "nick": "<nick>",
    "head": "<avatar-url>",
    "mainLogin": "qq",
    "cookieLength": 2880
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `success` | boolean | 上游 `ret=0`、`data.error_code=0` 且拿到 `vusession` 时为 `true` |
| `loggedIn` | boolean | 合并 Cookie 后的本地登录态 |
| `vuid` | string | 账号 vuid |
| `nick` | string | 昵称（`login_response.user_info.user_nick`） |
| `head` | string | 头像 URL（`login_response.user_info.user_head`） |
| `mainLogin` | string | `qq` 或 `wx`（`third_info.third_type === 2` 判为 `wx`，否则 `qq`） |
| `cookieLength` | number | 合并后的 Cookie 长度 |

成功时的本地副作用：

- 合并写入 `v_vusession`、`v_vuserid`、`main_login`、`v_vurefresh`（如有）。
- 微信登录写入 `v_t_access_token`、`v_t_openid`；QQ 登录写入 `vqq_vuserid`、`vqq_vusession`、`vqq_appid`、`vqq_openid`、`vqq_access_token` 等。
- 写入 `.data/cookie.txt`（0600）与 `.data/profile.json`（`nick`、`head`、`mainLogin`、`vuid`、`updatedAt`）。

### 业务失败（HTTP 仍为 200）

```json
{
  "ok": true,
  "data": {
    "success": false,
    "errorCode": "<上游错误码或 -1>",
    "message": "<上游 error_msg 或说明>"
  }
}
```

| 场景 | `message` 示例 |
|---|---|
| 上游顶层 `ret !== 0` 或无 `data` | 上游 `msg` 或 `登录接口返回异常` |
| `data.error_code !== 0` 或无 `login_response` | 上游 `error_msg` 或 `扫码登录失败，请重试` |
| 回包无 `vusession` | `登录回包未包含 vusession` |

> 判断是否登录成功请检查 `data.success === true`，不要只看 HTTP 200 或外层 `ok:true`。网络异常等未捕获错误才会返回 `502`。

---

# 账号数据（观看历史 / 关注）

> 以下三个接口都依赖登录 Cookie（`/api/attent/status` 匿名也可调用）。

## GET /api/history

获取当前登录账号的观看历史（上游 `trpc.video_history.interface_server.InterfaceService/GetList`）。返回上游完整结构。

- **认证**：**必须登录**。本地无 `v_vusession` 时返回 `401 {"ok":false,"error":"未登录：本地没有 v_vusession（请先 POST /api/cookie 导入登录后的 document.cookie）"}`；上游 `ret=15006` 时返回 `401`。
- **环境要求**：服务启动时需设置 `TXV_HISTORY_APPKEY`（网页端 `Trpc-Trans-Info` 的 history appkey）。未设置时上游会因请求头不合法而报错（通常为 502），不影响其他接口。
- **上游**：`POST https://pbaccess.video.qq.com/trpc.video_history.interface_server.InterfaceService/GetList?video_appid=3000010&vversion_platform=2&vversion_name=8.2.95`
  - 请求头：`Trpc-Trans-Info: {"history_head":"appid=web_attent&appkey=<TXV_HISTORY_APPKEY>"}`
  - 请求体：`{"data_version": <number>, "page_context": {}, "no_poster": true, "union_req": []}`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `data_version` | string/number | 否 | `0` | 数据版本；不传为 0。翻页时传上次返回的 `data.data_version` |
| `page_context` | string(JSON) | 否 | `{}` | 翻页上下文，传上次返回的 `data.page_context` 序列化后的字符串；非法 JSON 返回 400 `page_context must be JSON` |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/history"
```

```powershell
# 翻页：把第一页返回的 data_version 与 page_context 传回
$r = Invoke-RestMethod "http://127.0.0.1:8792/api/history"
$d = $r.data.data
$ctx = $d.page_context | ConvertTo-Json -Depth 20 -Compress
Invoke-RestMethod "http://127.0.0.1:8792/api/history?data_version=$($d.data_version)&page_context=$([uri]::EscapeDataString($ctx))"
```

### 成功返回

外层统一包裹的 `data` 就是上游返回对象 `{ret, msg, data}`：

```json
{
  "ok": true,
  "data": {
    "ret": 0,
    "msg": "",
    "data": {
      "data_version": "1798449977132137000",
      "msgs": [
        {
          "msg": {
            "appid": "ios",
            "record_id": "cid_<cid>",
            "data_version": "1798449977132137000",
            "lid": "",
            "cid": "<cid>",
            "vid": "<vid>",
            "pid": "",
            "plid": "",
            "view_date": "1798449921",
            "video_time": 1306,
            "from_context": "",
            "record_type": 0,
            "ihd": 0,
            "play_from": 4,
            "total_watch_time": 0,
            "scene": 0,
            "schedule_id": "",
            "season_id": "",
            "video_category": 0,
            "device_manufacturer": "",
            "device_model": "<device-model>",
            "device_id": "<device-id>",
            "sub_records": [
              { "vid": "<vid>", "video_time": 1306, "view_date": "1798449921", "view_date_ms": "<ms>" }
            ],
            "view_date_ms": "<ms>",
            "data_source": "<...>",
            "diagnostic_report": "<...>"
          },
          "poster": "<poster-url-or-object>",
          "union_datas": [],
          "skp_poster": "<...>",
          "extra_data": "<...>",
          "can_not_play": false
        }
      ],
      "is_update_all": true,
      "page_context": { "last_rank": "<...>", "page_index": 0, "page_size": 20, "update_all": true },
      "has_next": true,
      "total": 0,
      "ad_info_bytes": null,
      "report_conf": null,
      "storage_limit_by_scene": { "0": "<...>", "1": "<...>" },
      "sub_record_limit": 10
    }
  }
}
```

### 返回字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `data.ret` | number | 上游返回码，`0` 成功 |
| `data.msg` | string | 上游消息 |
| `data.data.data_version` | string | 数据版本（实测 19 位字符串，如 `"1798449977132137000"`） |
| `data.data.msgs` | array | 观看记录条目；实测登录账号返回 20 条 |
| `msgs[].msg` | object | 单条观看记录主体，字段见下表 |
| `msgs[].poster` | any | 海报信息（上游原样返回） |
| `msgs[].union_datas` | array | 聚合数据（上游原样返回） |
| `msgs[].skp_poster` / `extra_data` / `can_not_play` | any | 上游扩展字段 |
| `data.data.is_update_all` | boolean | 是否全量更新 |
| `data.data.page_context` | object | 翻页上下文：`last_rank`、`page_index`、`page_size`、`update_all` |
| `data.data.has_next` | boolean | 是否还有下一页 |
| `data.data.total` | number | 上游 total（实测可能为 0，翻页请以 `has_next` 为准） |
| `data.data.sub_record_limit` | number | 子记录数量上限（实测 10） |
| `data.data.storage_limit_by_scene` | object | 各场景存储上限配置 |
| `data.data.ad_info_bytes` / `report_conf` | any | 广告/上报配置，常为 `null` |

`msgs[].msg` 字段（实测返回的键）：

| 字段 | 说明 |
|---|---|
| `appid` | 来源端（实测如 `ios`） |
| `record_id` | 记录主键，如 `cid_<cid>` 或 `vid_<vid>` |
| `data_version` | 记录的数据版本 |
| `lid` / `pid` / `plid` | 频道/父子定位 ID，可为空 |
| `cid` / `vid` | 专辑/视频 ID |
| `view_date` | 观看时间（Unix 秒字符串） |
| `view_date_ms` | 观看时间（毫秒） |
| `video_time` | 观看进度（秒） |
| `total_watch_time` | 累计观看时长 |
| `from_context` | 来源上下文 |
| `record_type` / `ihd` / `play_from` / `scene` / `video_category` | 记录类型/播放来源等枚举值 |
| `schedule_id` / `season_id` | 排播/季 ID，可为空 |
| `device_manufacturer` / `device_model` / `device_id` | 设备信息（属于个人数据，请勿公开） |
| `sub_records` | 子记录数组（多视频/多集记录时包含各 `vid` 的进度） |
| `data_source` / `diagnostic_report` | 数据来源与诊断信息（上游原样返回） |

> 精度提示：`data_version` 是 19 位字符串，超过 JS `Number.MAX_SAFE_INTEGER`（`9007199254740991`）。本实现按上游网页端行为把查询参数转成数字再放入请求体，可能丢失末位精度；如翻页出现重复/异常，可尝试不传 `data_version` 只传 `page_context`，或等待后续版本改为字符串透传。

### 失败返回

未登录（HTTP 401）：

```json
{
  "ok": false,
  "error": "未登录：本地没有 v_vusession（请先 POST /api/cookie 导入登录后的 document.cookie）"
}
```

Cookie 过期/上游 `ret=15006`（HTTP 401）：

```json
{
  "ok": false,
  "error": "GetList ret=15006 unknow error.（需要有效的 v.qq.com 登录 Cookie；若已设置请检查是否过期 / 是否包含 v_vusession、v_vuserid、video_guid）"
}
```

参数错误（HTTP 400）：

```json
{ "ok": false, "error": "page_context must be JSON" }
```

其他上游错误（HTTP 502）：`{"ok":false,"error":"GetList ret=<...> ..."}`。

## GET /api/following

获取关注/订阅/追剧列表（上游 `AttentService/GetAttentList`）。

- **认证**：**必须登录**。未登录时上游返回 `ret=15006`，本地映射为 `401`
- **上游**：`POST https://pbaccess.video.qq.com/trpc.universal_backend_service.video_attent.AttentService/GetAttentList?video_appid=3000005&vversion_platform=16`，body `{ page_params: {}, page_context: {} }`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `page_params` | string(JSON) | 否 | `{}` | 分页参数对象，如 `{"page_size":20,"page_num":0}` 一类；非法 JSON 返回 400 `page_params must be JSON` |
| `page_context` | string(JSON) | 否 | `{}` | 上一页返回的 `page_context` 序列化；非法 JSON 返回 400 `page_context must be JSON` |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/following"
```

```powershell
$r = Invoke-RestMethod "http://127.0.0.1:8792/api/following"
$d = $r.data.data
if ($d.has_next) {
  $ctx = $d.page_context | ConvertTo-Json -Depth 20 -Compress
  Invoke-RestMethod "http://127.0.0.1:8792/api/following?page_context=$([uri]::EscapeDataString($ctx))"
}
```

### 成功返回

外层 `data` 为上游原始 `{ret, msg, data}`：

```json
{
  "ok": true,
  "data": {
    "ret": 0,
    "msg": "",
    "data": {
      "attent_items": [
        {
          "bid": "<cid>",
          "attent_type": 2,
          "ctime": "1740926769",
          "title": "<追剧/订阅的名称>",
          "sub_title": "更新至<...>集",
          "image": "https://<cover-url>",
          "extra_data": {
            "action_url": "txvideo://v.qq.com/VideoDetailActivity?cid=<cid>&lid=&vid=",
            "attent_key": "attent_type=2&rid=<cid>",
            "attent_state": "1",
            "content_form_id": "",
            "cover_checkup_time": "<datetime>",
            "epsode_pubtime": "<datetime>",
            "has_update": "false",
            "img_tag": "<url>",
            "imgtag_ver": "<json-string>",
            "last_cover": "<...>",
            "last_feature_cover_id": "<...>",
            "playing_status": "<...>",
            "real_update_time": "<...>",
            "score": "<...>",
            "type": "<...>",
            "type_name": "<...>",
            "uni_imgtag": "<...>",
            "update_info": "<...>",
            "update_time": "<...>",
            "view_progress": "<...>"
          }
        }
      ],
      "page_context": { "desc": "<...>", "last_rank": "<...>", "page": 1, "page_size": 20 },
      "total": 12,
      "has_next": false
    }
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `data.ret` / `data.msg` | number / string | 上游返回码与消息 |
| `data.data.attent_items` | array | 关注/追剧条目列表（实测某账号 12 条） |
| `attent_items[].bid` | string | 业务 ID（通常为专辑 `cid`） |
| `attent_items[].attent_type` | number | 关注类型（实测追剧类为 `2`） |
| `attent_items[].ctime` | string | 关注时间（Unix 秒字符串） |
| `attent_items[].title` | string | 名称/标题 |
| `attent_items[].sub_title` | string | 副标题（如更新进度） |
| `attent_items[].image` | string | 封面图 URL |
| `attent_items[].extra_data` | object | 扩展数据：`action_url`（App 跳转协议）、`attent_key`、`attent_state`、`has_update`、`update_info`、`view_progress`、`score`、`type_name` 等，字段随内容类型变化 |
| `data.data.page_context` | object | 翻页上下文：`desc`、`last_rank`、`page`、`page_size` |
| `data.data.total` | number | 总条数（实测 12） |
| `data.data.has_next` | boolean | 是否有下一页 |

> `extra_data` 中的字段名（含上游拼写如 `epsode_pubtime`）按原样透传，未做重命名。

### 失败返回

未登录 / 会话过期（HTTP 401）：

```json
{
  "ok": false,
  "error": "GetAttentList ret=15006 unknow error.（需要有效的 v.qq.com 登录 Cookie；若已设置请检查是否过期 / 是否包含 v_vusession、v_vuserid、video_guid）"
}
```

参数错误（HTTP 400）：

```json
{ "ok": false, "error": "page_params must be JSON" }
```

其他上游错误（HTTP 502）：`{"ok":false,"error":"GetAttentList ret=<...> ..."}`。

## GET /api/attent/status

批量查询对若干专辑/视频的关注状态（上游 `AttentService/GetAttentStatus`）。**匿名可用**。

- **认证**：匿名可用；登录时结果反映该账号关注关系
- **上游**：`POST https://pbaccess.video.qq.com/trpc.universal_backend_service.video_attent.AttentService/GetAttentStatus?video_appid=3000010&vversion_platform=16`，body `{ attent_key: ["cid_xxx", "vid_xxx", ...] }`

### 参数

| 参数 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `keys` | string | 是 | 无 | 逗号分隔的关注键列表，每个键形如 `cid_<cid>` 或 `vid_<vid>`；别名 `attent_key`。为空返回 400 `keys required (e.g. cid_mzc00200aaogpgh)` |

### 请求示例

```bash
curl "http://127.0.0.1:8792/api/attent/status?keys=cid_mzc00200aaogpgh,vid_k31984rg590"
```

```js
const keys = 'cid_mzc00200aaogpgh,vid_k31984rg590';
const r = await fetch('http://127.0.0.1:8792/api/attent/status?keys=' + keys).then(r => r.json());
for (const [k, v] of Object.entries(r.data.status)) console.log(k, v.value, v.label);
```

### 成功返回

```json
{
  "ok": true,
  "data": {
    "status": {
      "cid_mzc00200aaogpgh": { "value": 2, "label": "NO_ATTENT" },
      "vid_k31984rg590": { "value": 2, "label": "NO_ATTENT" }
    },
    "count_map": {},
    "loggedIn": false
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `status` | object | 键 → `{ value, label }`；由上游 `status_map` 映射 |
| `status[key].value` | number | 关注状态：`0=HOLDER`、`1=ATTENTED`、`2=NO_ATTENT` |
| `status[key].label` | string | 对应枚举名：`HOLDER` / `ATTENTED` / `NO_ATTENT` |
| `count_map` | object | 上游 `count_map` 原样返回（实测为空对象） |
| `loggedIn` | boolean | 本地是否为登录态 |

状态枚举（来自上游响应及客户端枚举）：

| value | label | 含义 |
|---|---|---|
| `0` | `HOLDER` | 持有/已拥有相关订阅关系（按上游定义） |
| `1` | `ATTENTED` | 已关注 |
| `2` | `NO_ATTENT` | 未关注 |

> 行为差异提示：匿名实测会为每个请求 key 返回状态（一般全是 `2`）；登录态实测同一批 key 返回的 `status` 为空对象、`count_map` 为空（上游只返回命中/已关注的项）。调用方应对 `status[key]` 做存在性判断。`count_map` 字段在上游实测中始终为空对象，仅透传。

### 失败返回

```json
{ "ok": false, "error": "keys required (e.g. cid_mzc00200aaogpgh)" }
```

```json
{ "ok": false, "error": "GetAttentStatus ret=... unknow error." }
```

---

# 接口速查表

| 方法 | 路径 | 认证 | 核心返回 |
|---|---|---|---|
| GET | `/` | 匿名 | 网页体验站 HTML |
| GET | `/api` | 匿名 | 接口清单对象（无 `ok/data` 包裹） |
| GET | `/api/me` | 匿名 | `{loggedIn,cookieLength,vuid,mainLogin,hasVideoGuid,nick,avatar}` |
| POST | `/api/cookie` | 匿名 | `{loggedIn,cookieLength}` |
| POST | `/api/logout` | 匿名 | `{loggedIn,cookieLength,keptDeviceCookie}` |
| GET | `/api/channels` | 匿名 | `{page_id,appid,has_next_page,page_context,card_types,items[],raw}` |
| GET | `/api/search` | 匿名 | `{keyword,totalNum,count,items[]}` |
| GET | `/api/hotrank` | 匿名 | `{tabs[{name,id,totalSize,items[{title}]}]}` |
| GET | `/api/video/detail` | 匿名 | 标题/简介/评分/演员/`episodes`/`seasons`/`sections`/`modules` |
| GET | `/api/video/episodes` | 匿名 | `{cid,vid,title,episodeAll,episodes,seasons,sections}` |
| GET | `/api/play` | 匿名最高 shd；登录可达 fhd | `{selectedQuality,qualities[],hlsUrl,lines[],m3u8Inline?,durationSec,sizeBytes,drm,enc,loginFlag,loggedIn,flowid}` |
| GET | `/api/definition/auth` | 匿名/登录结果不同 | `{vid,definitionKey,pay_info_status,canPlay,raw}` |
| GET | `/api/danmaku` | 匿名 | `{vid,total,segmentCount,segmentSpan,segments[{name,start,items[]}]}` |
| GET | `/api/history` | **登录** + `TXV_HISTORY_APPKEY` | 上游 `{ret,msg,data:{data_version,msgs[],page_context,has_next,...}}` |
| GET | `/api/following` | **登录** | 上游 `{ret,msg,data:{attent_items[],page_context,total,has_next}}` |
| GET | `/api/attent/status` | 匿名可用 | `{status{key:{value,label}},count_map,loggedIn}` |
| GET | `/api/login/qrcode` | 页面上下文 Cookie | `{ret,msg,data:{qr_code_id,expire_time},note?}` |
| GET | `/api/login/qrcode/status` | 同二维码上下文 | `{ret,msg,data:{status}}` |
| POST | `/api/login/qrcode/exchange` | 二维码已确认 | `{success,loggedIn,vuid,nick,head,mainLogin,cookieLength}` 或 `{success:false,errorCode,message}` |

更多：上游接口与 195 条 tRPC 路径 → [upstream-endpoints.md](upstream-endpoints.md)；返回码与枚举 → [ERRORCODES.md](ERRORCODES.md)；未封装的写接口线索（观看进度/弹幕/评论/追剧）→ [WRITE-ENDPOINTS.md](WRITE-ENDPOINTS.md)。
